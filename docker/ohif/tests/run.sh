#!/usr/bin/env bash
# Opt-in browser check of the optional imaging viewer: the built Aurora frontend,
# OHIF, the real nginx templates, Laravel and a throwaway Orthanc, driven by
# headless Chromium with generated DICOM. Read docs/testing/ohif-viewer.md first.
#
# The network is internal and no port is published. The browser shares nginx's
# network namespace, so it uses http://localhost (a secure context, like HTTPS).
#
#   OHIF_DIST         built OHIF files (default: the files in $OHIF_IMAGE)
#   OHIF_IMAGE        image built from docker/ohif/Dockerfile
#   PHP_IMAGE         PHP-FPM image (default: built from docker/beta/php.Dockerfile)
#   PLAYWRIGHT_IMAGE  image with Chromium (default: matches e2e/node_modules)
#   ARTIFACTS         folder for screenshots (default: none are kept)
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../../.." && pwd)
N="aurora-ohiftest-$$"
PG_IMAGE=${PG_IMAGE:-pgvector/pgvector:pg17}
OHIF_IMAGE=${OHIF_IMAGE:-aurora-ohif-dist:local}
SPA_DIST=${SPA_DIST:-$ROOT/frontend/dist}
TMP=$(mktemp -d)
cleanup() {
  docker ps -aq --filter "name=^$N-" | xargs -r docker rm -fv >/dev/null 2>&1 || true
  docker network rm "$N" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT
need() { [ -e "$1" ] || { echo "Missing $1. $2" >&2; exit 2; }; }
need "$SPA_DIST/index.html" "Run npm run build in frontend/."
need "$ROOT/e2e/node_modules/playwright-core/package.json" "Run npm ci in e2e/."
if [ -z "${OHIF_DIST:-}" ] && ! docker image inspect "$OHIF_IMAGE" >/dev/null 2>&1; then
  echo "Missing image $OHIF_IMAGE. Run: docker build -t $OHIF_IMAGE docker/ohif" >&2; exit 2
fi
PLAYWRIGHT_IMAGE=${PLAYWRIGHT_IMAGE:-mcr.microsoft.com/playwright:v$(sed -n 's/^  "version": "\(.*\)",/\1/p' "$ROOT/e2e/node_modules/playwright-core/package.json")-noble}
if [ -z "${PHP_IMAGE:-}" ]; then
  PHP_IMAGE=aurora-ohiftest-php:local
  docker build -q -t "$PHP_IMAGE" -f "$ROOT/docker/beta/php.Dockerfile" "$ROOT" >/dev/null
fi

# Static files are copied, because nginx's workers may not be able to read the checkout.
mkdir -p "$TMP/public/build" "$TMP/conf" "$TMP/shots"
if [ -n "${OHIF_DIST:-}" ]; then
  cp -r "$OHIF_DIST" "$TMP/public/ohif"
else
  docker create --name "$N-dist" "$OHIF_IMAGE" >/dev/null
  docker cp -q "$N-dist:/dist" "$TMP/public/ohif"
fi
cp "$ROOT/docker/ohif/app-config.js" "$ROOT/docker/ohif/ohif-bridge.js" "$TMP/public/ohif/"
cp -r "$SPA_DIST/." "$TMP/public/build/"
cp -r "$ROOT/backend/public/image" "$TMP/public/image"
# The beta policy is read from its own file, so this test follows any change to it.
APP_CSP=$(sed -n 's/.*add_header Content-Security-Policy "\(.*\)" always;.*/\1/p' "$ROOT/docker/beta/nginx.conf" | head -1)
[ -n "$APP_CSP" ] || { echo "No Content-Security-Policy found in docker/beta/nginx.conf" >&2; exit 2; }
APP_CSP=$APP_CSP python3 - "$HERE/csp-front.conf" "$ROOT/docker/beta/hosted-ingress.sh" > "$TMP/conf/front.conf" <<'PY'
import os, re, sys
from pathlib import Path

# This fixture runs directly on loopback, without the hosted entrypoint.
local = re.search(r'set \$aurora_socket "(ws://127\.0\.0\.1:[*])";', Path(sys.argv[2]).read_text())
if not local:
    sys.exit("Missing loopback WebSocket policy in the beta entrypoint")
policy = os.environ["APP_CSP"].replace("$aurora_socket", local[1])
print(Path(sys.argv[1]).read_text().replace("@APP_CSP@", policy))
PY
# The self-contained PHP image includes the application and locked dependencies.
# No checkout, host environment file, upload directory or database is mounted in PHP.
chmod -R a+rX "$TMP/public" "$TMP/conf"
chmod 0700 "$TMP/shots"

docker network create --internal "$N" >/dev/null
docker run -d --name "$N-pg" --network "$N" --network-alias pg --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=aurora -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=aurora_test "$PG_IMAGE" >/dev/null
# The archive exists only on this test's internal network. Generate its local
# login once, then pass it only to the proxy and the fixture setup.
archive_password=$(python3 -c 'import secrets; print(secrets.token_hex(24))')
archive_login="viewer:$archive_password"
archive_users=$(printf '{"viewer":"%s"}' "$archive_password")
docker run -d --name "$N-orthanc" --network "$N" --network-alias orthanc -e DICOM_WEB_PLUGIN_ENABLED=true \
  -e ORTHANC__AUTHENTICATION_ENABLED=true -e ORTHANC__REGISTERED_USERS="$archive_users" orthancteam/orthanc:latest >/dev/null
KEY="base64:$(head -c32 /dev/urandom | base64)"
php_run() { # name suffix, network alias, viewer enabled
  docker run -d --name "$N-$1" --network "$N" --network-alias "$2" --entrypoint php-fpm -w /var/www/html \
    -e APP_ENV=testing -e APP_KEY="$KEY" -e LOG_CHANNEL=stderr -e CACHE_STORE=file -e QUEUE_CONNECTION=sync \
    -e SESSION_DRIVER=array -e BROADCAST_CONNECTION=null -e DB_CONNECTION=pgsql -e DB_HOST=pg -e DB_PORT=5432 \
    -e DB_DATABASE=aurora_test -e DB_USERNAME=aurora -e DB_PASSWORD= -e DB_MIGRATIONS_TABLE=public.migrations \
    -e IMAGING_VIEWER_ENABLED="$3" "$PHP_IMAGE" >/dev/null
}
php_run php php true
php_run php-off php-off false
nginx_run() { # name suffix, php container, extra docker args...
  local name=$1 php=$2; shift 2
  local ip; ip=$(docker inspect -f "{{(index .NetworkSettings.Networks \"$N\").IPAddress}}" "$N-$php")
  docker run -d --name "$N-$name" --network "$N" --add-host "php:$ip" \
    -v "$TMP/public:/var/www/html/public:ro" -v "$TMP/conf/front.conf:/etc/nginx/conf.d/front.conf:ro" \
    -v "$ROOT/docker/nginx/default.conf.template:/etc/nginx/templates/default.conf.template:ro" "$@" nginx:1.27-alpine >/dev/null
}
nginx_run off php-off -e NGINX_ENVSUBST_FILTER=ORTHANC_PROXY_AUTH
nginx_run on php -v "$ROOT/docker/nginx/imaging:/etc/nginx/templates/imaging:ro" \
  -e ORTHANC_PROXY_AUTH="Basic $(printf %s "$archive_login" | base64)" -e ORTHANC_PROXY_UPSTREAM=http://orthanc:8042 \
  -e 'NGINX_ENVSUBST_FILTER=^ORTHANC_PROXY_(AUTH|UPSTREAM)$'

ready=no
for _ in $(seq 40); do
  for side in off on; do
    if [ "$(docker inspect -f '{{.State.Running}}' "$N-$side")" != true ]; then
      echo "Viewer test nginx ($side) exited before readiness" >&2
      docker logs "$N-$side" 2>&1 | grep 'emerg' >&2 || true
      exit 1
    fi
  done
  if docker exec "$N-pg" pg_isready -h 127.0.0.1 -U aurora -d aurora_test >/dev/null 2>&1 \
    && docker exec "$N-off" curl -sf --user "$archive_login" http://orthanc:8042/system >/dev/null; then ready=yes; break; fi
  sleep 1
done
[ $ready = yes ] || { echo "PostgreSQL or Orthanc did not become ready" >&2; exit 1; }
docker exec "$N-php" php artisan migrate --no-interaction >/dev/null

KNOWN=1.2.826.0.1.3680043.10.1; OTHER=1.2.826.0.1.3680043.10.2
LOGIN=$(docker exec -i -e KNOWN="$KNOWN" "$N-php" php < "$HERE/seed.php")

browser() { # nginx to visit, scenario
  local -a seed_env=()
  if [[ $2 == seed ]]; then seed_env=(-e FIXTURE_ARCHIVE_LOGIN="$archive_login"); fi
  docker run --rm --name "$N-browser" --network "container:$N-$1" --user "$(id -u):$(id -g)" --shm-size=512m \
    "${seed_env[@]}" -e HOME=/tmp -e KNOWN="$KNOWN" -e OTHER="$OTHER" -e LOGIN="$LOGIN" \
    -v "$HERE:/tests:ro" -v "$ROOT/e2e/node_modules/playwright-core:/tests-lib/node_modules/playwright-core:ro" \
    -v "$TMP/shots:/shots" "$PLAYWRIGHT_IMAGE" node /tests/viewer.mjs "$2"
}
status=0
browser on seed || status=1
if [ $status = 0 ]; then
  browser on connected || status=1
  browser on measurement || status=1
  browser off disconnected || status=1
  docker stop -t 2 "$N-orthanc" >/dev/null
  browser on pacs-down || status=1
fi
if [ -n "${ARTIFACTS:-}" ]; then mkdir -p "$ARTIFACTS"; cp "$TMP"/shots/*.png "$ARTIFACTS"/ 2>/dev/null || true; fi
[ $status = 0 ] && echo "PASS" || { echo "FAIL" >&2; docker logs --tail 15 "$N-on" 2>&1 | grep -E 'emerg|error' >&2 || true; }
exit $status
