#!/usr/bin/env bash
# Checks what the imaging gateway passes to the archive, using a stand-in archive
# that repeats each request back. No real archive, login or image is used.
set -euo pipefail
cd "$(dirname "$0")/../.."
N="aurora-pacstest-$$"
TMP=$(mktemp -d)
cleanup() {
    docker rm -f "$N-pacs" "$N-archive" >/dev/null 2>&1 || true
    docker network rm "$N" >/dev/null 2>&1 || true
    docker image rm "$N:local" "$N-ohif:local" >/dev/null 2>&1 || true
    rm -r "$TMP"
}
trap cleanup EXIT
printf 'FROM busybox\nRUN mkdir /dist && echo viewer > /dist/index.html\n' | docker build -q -t "$N-ohif:local" - >/dev/null
docker build -q -t "$N:local" --build-arg OHIF_IMAGE="$N-ohif:local" -f docker/beta/pacs.Dockerfile . >/dev/null
echo 'server { listen 8042; location / { return 200 "$request_method $request_uri auth=$http_authorization cookie=$http_cookie\n"; } }' > "$TMP/echo.conf"
chmod 755 "$TMP"; chmod 644 "$TMP/echo.conf"
docker network create --internal "$N" >/dev/null
docker run -d --name "$N-archive" --network "$N" --network-alias archive -v "$TMP/echo.conf:/etc/nginx/conf.d/default.conf:ro" nginx:1.27-alpine >/dev/null
docker run -d --name "$N-pacs" --network "$N" -e AURORA_ORTHANC_UPSTREAM=http://archive:8042 -e AURORA_ORTHANC_AUTH=dGVzdDp0ZXN0 "$N:local" >/dev/null
request() { docker exec "$N-pacs" curl -s -o /dev/stdout -w '%{http_code}' -H 'Cookie: aurora_imaging=x' -H 'Authorization: Bearer x' "$@"; }
for _ in {1..20}; do [[ $(request http://127.0.0.1:8080/healthz) == 204 ]] && break; sleep 0.5; done 2>/dev/null
[[ $(docker inspect -f '{{.State.Running}}' "$N-pacs") == true ]] || { docker logs "$N-pacs" 2>&1 | grep emerg >&2; exit 1; }
fails=0
check() { if [[ $3 == *"$2"* ]]; then echo "ok    $1"; else echo "FAIL  $1 (expected $2, got $3)"; fails=$((fails + 1)); fi; }
refuse() { local got; got=$(request "${@:2}"); check "$1" '403' "${got: -3}"; [[ $got != *auth=* ]] || { echo "FAIL  $1 reached the archive"; fails=$((fails + 1)); }; }
base=http://127.0.0.1:8080/dicom-web/studies
listed=$(sed -n 's/^    "scan": "\(.*\)",$/\1/p' backend/resources/imaging/example-scans.json | head -1)
other=1.2.826.0.1.3680043.10.999

check 'search is rebuilt and authenticated' "GET /dicom-web/studies?StudyInstanceUID=$listed&includefield=00081030,00080060,00080061,00201206,00201208 auth=Basic dGVzdDp0ZXN0 cookie=" "$(request "$base?StudyInstanceUID=$listed&PatientName=*&limit=500")"
check 'metadata drops the query' "GET /dicom-web/studies/$listed/series/1.2/metadata auth=Basic dGVzdDp0ZXN0 cookie=" "$(request "$base/$listed/series/1.2/metadata?x=1")"
check 'frames open' "/series/1.2/instances/1.3/frames/1 " "$(request "$base/$listed/series/1.2/instances/1.3/frames/1")"
refuse 'an unlisted study' "$base/$other/series"
refuse 'an unlisted search' "$base?StudyInstanceUID=$other"
refuse 'a search without a study' "$base"
refuse 'a search by name' "$base?PatientName=A*"
refuse 'a list of studies' "$base?StudyInstanceUID=$listed,$other"
refuse 'an encoded list' "$base?StudyInstanceUID=$listed%5C$other"
refuse 'a longer identifier' "$base/$listed.1/series"
refuse 'the unlisted study first in a repeated parameter' "$base?StudyInstanceUID=$other&StudyInstanceUID=$listed"
refuse 'a path that climbs to another study' --path-as-is "$base/$listed/../$other/series"
refuse 'writing' -X POST "$base/$listed/series"
refuse 'deleting' -X DELETE "$base/$listed/series"
repeated=$(request "$base?StudyInstanceUID=$listed&StudyInstanceUID=$other")
[[ $repeated != *"$other"* ]] && echo 'ok    a second study in a search is dropped' || { echo 'FAIL  second study reached the archive'; fails=$((fails + 1)); }
for path in /studies /patients /tools/find /system /instances /dicom-web/series /dicom-web/instances /wado /app/explorer.html "/dicom-web/studies/$listed/archive"; do
    got=$(request "http://127.0.0.1:8080$path"); check "no $path" 404 "${got: -3}"
done
check 'the viewer is served' viewer "$(request http://127.0.0.1:8080/ohif/viewer)"
((fails == 0)) && echo PASS || { echo "$fails failed" >&2; exit 1; }
