#!/bin/sh
# Only the hosted profile has a TLS-terminating proxy. The local profile
# accepts direct HTTP and ignores client-supplied forwarding headers.
set -eu
proxy=/etc/nginx/aurora-proxy.inc
params=/etc/nginx/aurora-tls.inc
: > "$proxy"
: > "$params"
case "${AURORA_INGRESS_SCHEME:-http}" in
    https)
        # Host port is bound to loopback. Apache sets X-Aurora-Client-IP
        # to the peer address, replacing any incoming header of that name.
        gateway=$(ip -4 route show default | awk 'NR == 1 {print $3}')
        case "$gateway" in
            ''|*[!0-9.]*) echo 'Missing ingress gateway' >&2; exit 1 ;;
        esac
        printf 'set_real_ip_from %s;\nreal_ip_header X-Aurora-Client-IP;\n' "$gateway" > "$proxy"
        echo 'set $aurora_socket "wss://aurora.acumenus.net";' >> "$proxy"
        echo 'fastcgi_param HTTPS on;' > "$params"
        ;;
    http)
        echo 'set $aurora_socket "ws://127.0.0.1:*";' > "$proxy"
        ;;
    *) exit 1 ;;
esac
# The viewer and image proxy exist only when the operator connects them.
case "${AURORA_IMAGING:-false}" in
    true) cp /etc/nginx/aurora-imaging/locations.inc /etc/nginx/aurora-imaging.inc ;;
    false) : > /etc/nginx/aurora-imaging.inc ;;
    *) echo 'AURORA_IMAGING is true or false' >&2; exit 1 ;;
esac
