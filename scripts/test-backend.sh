#!/usr/bin/env bash
# Build the same PHP extensions as the beta and exercise a new test DB only.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
project="aurora-test-$(openssl rand -hex 8)"
test_compose() {
    docker compose --env-file /dev/null -p "$project" -f "$root/docker/beta/tests.yml" "$@"
}
test_compose build backend
trap 'test_compose down --volumes' EXIT
test_compose up -d --wait database
test_compose run --rm -T backend "$@"
