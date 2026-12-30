# Used by docker/beta/nginx.conf only when AURORA_IMAGING=true; see hosted-ingress.sh.
# Variables keep nginx running, and re-resolve names, when the gateway restarts.
set $imaging_gateway "pacs:8080";
set $imaging_php "php:9000";
location = /ohif { return 301 /ohif/; }
location ^~ /ohif/ {
    limit_except GET { deny all; }
    proxy_pass http://$imaging_gateway;
    proxy_set_header Cookie "";
    proxy_set_header Authorization "";
    # Only this same-origin viewer needs WebAssembly and inline initialization.
    add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob: data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'" always;
    add_header X-Frame-Options SAMEORIGIN always;
    add_header Referrer-Policy no-referrer always;
    add_header X-Content-Type-Options nosniff always;
    add_header X-Robots-Tag "noindex, nofollow, noarchive" always;
}
location ^~ /orthanc/ {
    include /etc/nginx/aurora-imaging/proxy.inc;
    return 404;
}
