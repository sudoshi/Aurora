# Optional imaging gateway for the synthetic beta (compose profile "imaging").
# It serves the OHIF viewer and is the only container holding the Orthanc login.
# The archive is shared, so the gateway knows only the listed example scans.
ARG OHIF_IMAGE=aurora-ohif-dist:local
FROM ${OHIF_IMAGE} AS ohif

FROM nginx:1.27-alpine
COPY --from=ohif /dist/ /usr/share/nginx/html/ohif/
COPY docker/ohif/app-config.js docker/ohif/ohif-bridge.js /usr/share/nginx/html/ohif/
COPY docker/beta/pacs/ /etc/nginx/templates/
COPY backend/resources/imaging/example-scans.json /tmp/example-scans.json
# One "scan" line per entry; the build fails if any of them is not a plain UID.
RUN set -eu; \
    sed -n 's/^    "scan": "\([0-9][0-9.]*\)",$/    "\1" 1;/p' /tmp/example-scans.json > /tmp/scans; \
    test "$(wc -l < /tmp/scans)" -gt 0; \
    test "$(wc -l < /tmp/scans)" -eq "$(grep -c '"scan":' /tmp/example-scans.json)"; \
    { echo 'map_hash_bucket_size 128;'; echo 'map $study $listed {'; echo '    default 0;'; cat /tmp/scans; echo '}'; } > /etc/nginx/conf.d/00-example-scans.conf; \
    rm /tmp/scans /tmp/example-scans.json; \
    chmod -R a+rX /usr/share/nginx/html
ENV NGINX_ENVSUBST_FILTER="^AURORA_ORTHANC_"
