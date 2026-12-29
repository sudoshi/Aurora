#!/usr/bin/env bash
# Validate these templates without a running server or any notification receiver.
set -euo pipefail
rules=$(cd "$(dirname "$0")/../docker/beta/prometheus" && pwd)
args=(--rm --network none --user "$(id -u):$(id -g)" -v "$rules:/checks:ro" -w /checks)
check_prometheus() {
    docker run "${args[@]}" --entrypoint /bin/promtool prom/prometheus:v3.5.0 "$@"
}
check_prometheus check config --syntax-only prometheus.yml
check_prometheus check rules alerts.yml
check_prometheus test rules alerts.test.yml
docker run "${args[@]}" --entrypoint /bin/amtool prom/alertmanager:v0.28.1 check-config alertmanager.yml
