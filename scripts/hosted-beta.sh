#!/usr/bin/env bash
# One explicitly selected HTTPS site. Never point the local test suite here.
set -euo pipefail
umask 077
root=$(cd "$(dirname "$0")/.." && pwd)
export AURORA_BETA_PROJECT=aurora-beta-hosted
export AURORA_BETA_STATE="$HOME/.local/state/aurora-beta-hosted"
export AURORA_BETA_PORT=8085
case ${1:-help} in
    init) exec "$root/scripts/beta.sh" init-hosted ;;
    validate|build|stage|preview|up|check|metrics|status|cardiac-demo|backup|restore-test|stop)
        exec "$root/scripts/beta.sh" "$@" ;;
    *)
        echo 'Usage: scripts/hosted-beta.sh init|validate|build|stage|preview|up|check|metrics|status|cardiac-demo|backup|restore-test|stop'
        echo 'Only up publishes the site on 127.0.0.1:8085. Obtain release approval before using it.'
        exit 2 ;;
esac
