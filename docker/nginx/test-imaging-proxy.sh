#!/usr/bin/env bash
# End-to-end check of the optional imaging proxy: real nginx templates, Laravel
# and a throwaway Orthanc with synthetic studies, on a private Docker network.
# Publishes no ports, reads no .env and touches no existing database or PACS.
#
#   PHP_IMAGE     PHP-FPM image with pdo_pgsql (default: aurora-php)
#   PG_IMAGE      PostgreSQL image with pgvector
#   ROUTES_FILE   api.php to test with (default: backend/routes/api.php)
#   NGINX_TEMPLATE  default.conf.template (default) or dev.conf.template
set -euo pipefail
cd "$(dirname "$0")/../.."
ROOT=$PWD
N="aurora-imgtest-$$"
PHP_IMAGE=${PHP_IMAGE:-aurora-php}
PG_IMAGE=${PG_IMAGE:-pgvector/pgvector:pg16}
ROUTES_FILE=${ROUTES_FILE:-$ROOT/backend/routes/api.php}
NGINX_TEMPLATE=${NGINX_TEMPLATE:-default.conf.template}
TMP=$(mktemp -d)
cleanup() {
  docker rm -f "$N-pg" "$N-orthanc" "$N-php" "$N-nginx" "$N-off" >/dev/null 2>&1 || true
  docker network rm "$N" >/dev/null 2>&1 || true
  rm -f "$TMP/fpm.conf"; rmdir "$TMP"
}
trap cleanup EXIT
fails=0
check() { if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1 (expected $2, got $3)"; fails=$((fails + 1)); fi; }

docker network create --internal "$N" >/dev/null
docker run -d --name "$N-pg" --network "$N" --network-alias pg --tmpfs /docker-entrypoint-initdb.d \
  --tmpfs /var/lib/postgresql/data -e POSTGRES_USER=aurora -e POSTGRES_PASSWORD=synthetic -e POSTGRES_DB=aurora_test "$PG_IMAGE" >/dev/null
docker run -d --name "$N-orthanc" --network "$N" --network-alias orthanc -e DICOM_WEB_PLUGIN_ENABLED=true \
  -e ORTHANC__AUTHENTICATION_ENABLED=true -e 'ORTHANC__REGISTERED_USERS={"viewer":"synthetic"}' orthancteam/orthanc:latest >/dev/null
# Workers run as the checkout's owner: its files may not be readable by www-data.
printf '[www]\nclear_env = no\nuser = %s\ngroup = %s\n' "$(id -u)" "$(id -g)" > "$TMP/fpm.conf"
docker run -d --name "$N-php" --network "$N" --network-alias php --entrypoint php-fpm -w /var/www/html \
  -v "$ROOT/backend:/var/www/html:ro" -v "$ROUTES_FILE:/var/www/html/routes/api.php:ro" \
  -v "$TMP/fpm.conf:/usr/local/etc/php-fpm.d/zzz-env.conf:ro" --tmpfs /var/www/html/storage/framework:mode=1777 \
  -e APP_ENV=testing -e APP_KEY="base64:$(head -c32 /dev/urandom | base64)" -e LOG_CHANNEL=stderr -e CACHE_STORE=file -e QUEUE_CONNECTION=sync \
  -e SESSION_DRIVER=array -e BROADCAST_CONNECTION=null -e DB_CONNECTION=pgsql -e DB_HOST=pg -e DB_PORT=5432 -e DB_DATABASE=aurora_test \
  -e DB_USERNAME=aurora -e DB_PASSWORD=synthetic -e DB_MIGRATIONS_TABLE=public.migrations -e IMAGING_VIEWER_ENABLED=true "$PHP_IMAGE" >/dev/null

nginx_run() { # name, extra docker args...
  local name=$1; shift
  docker run -d --name "$name" --network "$N" --network-alias node --add-host reverb:127.0.0.1 --tmpfs /var/www/html/public \
    -v "$ROOT/docker/nginx/$NGINX_TEMPLATE:/etc/nginx/templates/default.conf.template:ro" "$@" nginx:1.27-alpine >/dev/null
}
nginx_run "$N-off" -e NGINX_ENVSUBST_FILTER=ORTHANC_PROXY_AUTH
nginx_run "$N-nginx" -v "$ROOT/docker/nginx/imaging:/etc/nginx/templates/imaging:ro" \
  -e ORTHANC_PROXY_AUTH="Basic $(printf viewer:synthetic | base64)" -e ORTHANC_PROXY_UPSTREAM=http://orthanc:8042 \
  -e 'NGINX_ENVSUBST_FILTER=^ORTHANC_PROXY_(AUTH|UPSTREAM)$'

art() { docker exec "$N-php" php artisan "$@"; }
tink() { docker exec "$N-php" php -r 'require "vendor/autoload.php"; $a=require "bootstrap/app.php"; $a->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap(); '"$1"; }
curlx() { docker exec "$N-off" curl -s -m 20 "$@"; }
O=(-u viewer:synthetic)
ready=no
for _ in $(seq 25); do
  if docker exec "$N-pg" pg_isready -h 127.0.0.1 -U aurora -d aurora_test >/dev/null 2>&1 \
    && curlx -f "${O[@]}" http://orthanc:8042/system >/dev/null; then ready=yes; break; fi
  sleep 1
done
[ $ready = yes ] || { echo "PostgreSQL or Orthanc did not become ready"; exit 1; }
art migrate --no-interaction >/dev/null

# Two synthetic studies; only the first is registered in Aurora.
KNOWN=1.2.826.0.1.3680043.10.1; OTHER=1.2.826.0.1.3680043.10.2
PX='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg=='
for u in $KNOWN $OTHER; do
  curlx -f "${O[@]}" http://orthanc:8042/tools/create-dicom -d "{\"Force\":true,\"Tags\":{\"PatientName\":\"SYNTHETIC\",\"PatientID\":\"SYN-$u\",\"Modality\":\"OT\",\"StudyInstanceUID\":\"$u\",\"SeriesInstanceUID\":\"$u.1\",\"SOPInstanceUID\":\"$u.1.1\",\"SOPClassUID\":\"1.2.840.10008.5.1.4.1.1.7\"},\"Content\":\"$PX\"}" >/dev/null
done
TOKEN=$(tink '$p=App\Models\Clinical\ClinicalPatient::factory()->create(); App\Models\Clinical\ImagingStudy::create(["patient_id"=>$p->id,"study_uid"=>"'$KNOWN'","modality"=>"OT"]); echo App\Models\User::factory()->create(["is_active"=>true])->createToken("auth-token")->plainTextToken;')

B="http://$N-nginx"; W="$B/orthanc/dicom-web"
code() { curlx -o /dev/null -w '%{http_code}' --path-as-is "$@"; }
check "off by default: DICOMweb"        404 "$(code "http://$N-off/orthanc/dicom-web/studies/$KNOWN/metadata")"
check "off by default: Orthanc REST"    404 "$(code "http://$N-off/orthanc/system")"
check "no cookie"                       401 "$(code "$W/studies/$KNOWN/metadata")"
check "bearer alone is not enough"      401 "$(code -H "Authorization: Bearer $TOKEN" "$W/studies/$KNOWN/metadata")"
check "session needs sign-in"           401 "$(code -X POST -H 'Accept: application/json' "$B/api/imaging/viewer-session")"
COOKIE=$(curlx -D - -o /dev/null -X POST -H 'Accept: application/json' -H "Authorization: Bearer $TOKEN" "$B/api/imaging/viewer-session" | sed -n 's/^[Ss]et-[Cc]ookie: \(aurora_imaging=[^;]*\).*/\1/p' | tr -d '\r')
C=(-H "Cookie: $COOKIE")
check "session issued"                  yes "$([ -n "$COOKIE" ] && echo yes || echo no)"

check "study lookup"                    200 "$(code "${C[@]}" "$W/studies?limit=101&StudyInstanceUID=$KNOWN")"
check "lookup returns that study"       1 "$(curlx "${C[@]}" "$W/studies?StudyInstanceUID=$KNOWN" | grep -o "\"$KNOWN\"" | sort -u | wc -l)"
for p in metadata series "series/$KNOWN.1/metadata" "series/$KNOWN.1/instances" "series/$KNOWN.1/instances/$KNOWN.1.1/metadata" "series/$KNOWN.1/instances/$KNOWN.1.1/frames/1" "series/$KNOWN.1/instances/$KNOWN.1.1/rendered"; do
  check "read $p"                       200 "$(code "${C[@]}" "$W/studies/$KNOWN/$p")"
done

check "study outside Aurora: metadata"  403 "$(code "${C[@]}" "$W/studies/$OTHER/metadata")"
check "study outside Aurora: lookup"    403 "$(code "${C[@]}" "$W/studies?StudyInstanceUID=$OTHER")"
check "archive listing is refused"      403 "$(code "${C[@]}" "$W/studies")"
check "patient search is refused"       403 "$(code "${C[@]}" "$W/studies?PatientID=SYN-$OTHER")"
leak() { curlx "${C[@]}" --path-as-is "$1" | grep -c "$OTHER" || true; }
check "duplicate filter"                0 "$(leak "$W/studies?StudyInstanceUID=$KNOWN&StudyInstanceUID=$OTHER")"
check "hex-tag filter"                  0 "$(leak "$W/studies?StudyInstanceUID=$KNOWN&0020000D=$OTHER")"
check "filter on a series list"         0 "$(leak "$W/studies/$KNOWN/series?StudyInstanceUID=$OTHER")"
# Orthanc must refuse a series or instance that is not in the authorized study.
for p in "$OTHER.1/metadata" "$OTHER.1/thumbnail" "$OTHER.1/rendered" "$OTHER.1/instances/$OTHER.1.1" "$OTHER.1/instances/$OTHER.1.1/metadata" \
  "$OTHER.1/instances/$OTHER.1.1/frames/1" "$OTHER.1/instances/$OTHER.1.1/rendered" "$OTHER.1/instances/$OTHER.1.1/bulk/7FE00010" \
  "$KNOWN.1/instances/$OTHER.1.1/metadata" "$KNOWN.1/instances/$OTHER.1.1/frames/1" "$KNOWN.1/instances/$OTHER.1.1/rendered"; do
  check "cross-study series/$p"         404 "$(code "${C[@]}" "$W/studies/$KNOWN/series/$p")"
done
check "cross-study instance list"       "[]" "$(curlx "${C[@]}" "$W/studies/$KNOWN/series/$OTHER.1/instances")"
check "encoded path traversal"          0 "$(leak "$W/studies/$KNOWN/series/..%2f..%2f$OTHER/metadata")"
for p in system patients tools/find dicom-web/instances dicom-web/series app/explorer.html _authorize; do
  check "blocked: /$p"                  404 "$(code "${C[@]}" "$B/orthanc/$p")"
done
for m in POST PUT DELETE; do
  check "$m refused"                    405 "$(code "${C[@]}" -X $m "$W/studies/$KNOWN/metadata")"
done
check "both studies still stored"       2 "$(curlx "${O[@]}" http://orthanc:8042/studies | grep -c '"')"
check "one audit row for this study"    1 "$(tink 'echo App\Models\UserAuditLog::where("feature","imaging-viewer")->count();')"
tink 'App\Models\User::query()->each(fn($u)=>$u->tokens()->delete());'
check "logout ends access"              401 "$(code "${C[@]}" "$W/studies/$KNOWN/metadata")"

[ "$fails" -eq 0 ] && echo "all checks passed ($NGINX_TEMPLATE)" || { echo "$fails check(s) failed"; docker logs --tail 15 "$N-nginx" 2>&1 | grep -E 'emerg|error' || true; exit 1; }
