#!/usr/bin/env bash
# Manage only the standalone, synthetic Compose project.
set -euo pipefail
umask 077
root=$(cd "$(dirname "$0")/.." && pwd)
state_dir=${AURORA_BETA_STATE:-${XDG_STATE_HOME:-$HOME/.local/state}/aurora-beta}
project=${AURORA_BETA_PROJECT:-aurora-beta}
[[ $project =~ ^aurora-beta(-[a-z0-9-]+)?$ ]] || { echo 'Use an aurora-beta project name.' >&2; exit 2; }
settings="$state_dir/runtime.env"
action=${1:-help}

init_beta() {
    if [[ -e $settings ]]; then
        echo "Keeping existing settings in $settings"
        return
    fi
    local port=${AURORA_BETA_PORT:-8185}
    if [[ $action == init-hosted ]]; then
        [[ $project == aurora-beta-hosted && $port == 8085 && $state_dir == "$HOME/.local/state/aurora-beta-hosted" ]] || {
            echo 'Select the dedicated site using scripts/hosted-beta.sh.' >&2
            exit 2
        }
    elif [[ $project == aurora-beta-hosted || ! $port =~ ^[1-9][0-9]{3,4}$ ]] ||
        ((port < 1024 || port > 65535 || port == 8085)); then
        echo 'Select an unprivileged loopback port. Port 8085 is reserved for public ingress.' >&2
        exit 2
    fi
    mkdir -p "$state_dir"
    local temp
    temp=$(mktemp "$state_dir/.beta-XXXXXXXX")
    {
        echo "BETA_PORT=$port"
        if [[ $action == init-hosted ]]; then
            echo "BETA_URL=https://aurora.acumenus.net"
            echo "BETA_HOST=aurora.acumenus.net"
            echo "BETA_SCHEME=https"
            echo "BETA_BROWSER_PORT=443"
            echo "BETA_SECURE_COOKIE=true"
        else
            echo "BETA_URL=http://127.0.0.1:$port"
            echo "BETA_HOST=127.0.0.1"
            echo "BETA_SCHEME=http"
            echo "BETA_BROWSER_PORT=$port"
            # The browser suite drives one account faster than a person can.
            # A hosted install keeps the default of 300 requests a minute.
            echo "BETA_API_RATE_LIMIT=3000"
        fi
        printf 'BETA_APP_KEY=base64:%s\n' "$(openssl rand -base64 32)"
        printf 'BETA_DATABASE_PASSWORD=%s\n' "$(openssl rand -hex 32)"
        printf 'BETA_REALTIME_KEY=%s\n' "$(openssl rand -hex 16)"
        printf 'BETA_REALTIME_SECRET=%s\n' "$(openssl rand -hex 32)"
        printf 'BETA_AI_TOKEN=%s\n' "$(openssl rand -hex 32)"
        printf 'BETA_METRICS_TOKEN=%s\n' "$(openssl rand -hex 32)"
        echo "BETA_WORKER_TRIES=3"
        echo "BETA_WORKER_TIMEOUT=300"
        printf 'BETA_ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 20)"
        printf 'BETA_REVIEWER_PASSWORD=%s\n' "$(openssl rand -hex 20)"
    } > "$temp"
    ln "$temp" "$settings"
    rm "$temp"
    echo "Created private synthetic settings in $settings"
}

setting() {
    sed -n "s/^$1=//p" "$settings"
}

beta_compose() {
    docker compose --project-name "$project" --env-file "$settings" -f "$root/docker-compose.beta.yml" "$@"
}

health_check() {
    local origin="http://127.0.0.1:$(setting BETA_PORT)"
    curl --retry 5 --retry-delay 2 --retry-connrefused -fsS "$origin/api/health/ready" \
        | grep -q '"status":"ready"'
    curl -fsS "$origin/login" | grep -q '/build/assets/'
    echo "Beta application and database are ready on $origin"
}

case "$action" in
    init|init-hosted) init_beta; exit ;;
    help|-h|--help)
        echo "Usage: scripts/beta.sh init|validate|build|up|check|metrics|contracts|test|baseline|status|cardiac-demo|backup|restore-test [backup-directory]|stop"
        exit ;;
esac

if [[ ! -f $settings ]]; then
    echo 'Run scripts/beta.sh init to create a new synthetic configuration.' >&2
    exit 2
fi
# Use this project's private values only. Explicit Compose --env-file keeps
# the repository's deployment .env out of the beta build.
unset BETA_SECURE_COOKIE BETA_PORT BETA_URL BETA_HOST BETA_SCHEME BETA_BROWSER_PORT BETA_APP_KEY \
    BETA_DATABASE_PASSWORD BETA_AI_TOKEN BETA_REALTIME_KEY BETA_REALTIME_SECRET \
    BETA_ADMIN_PASSWORD BETA_REVIEWER_PASSWORD BETA_METRICS_TOKEN BETA_API_RATE_LIMIT BETA_WORKER_TRIES BETA_WORKER_TIMEOUT BETA_GEMINI_API_KEY BETA_CLINVAR_ENABLED \
    BETA_IMAGING_ENABLED BETA_ORTHANC_UPSTREAM BETA_ORTHANC_AUTH COMPOSE_PROFILES
clinvar=$(setting BETA_CLINVAR_ENABLED)
[[ ${clinvar:-false} == true || ${clinvar:-false} == false ]] || { echo "BETA_CLINVAR_ENABLED is true or false." >&2; exit 2; }
imaging=$(setting BETA_IMAGING_ENABLED)
[[ ${imaging:-false} == true || ${imaging:-false} == false ]] || { echo "BETA_IMAGING_ENABLED is true or false." >&2; exit 2; }
if [[ ${imaging:-false} == true ]]; then
    [[ $(setting BETA_ORTHANC_UPSTREAM) =~ ^https?://[A-Za-z0-9.-]+(:[0-9]+)?$ && $(setting BETA_ORTHANC_AUTH) =~ ^[A-Za-z0-9+/]+=*$ ]] || {
        echo "Imaging needs BETA_ORTHANC_UPSTREAM (origin, no trailing slash) and BETA_ORTHANC_AUTH (base64 of user:password)." >&2
        exit 2
    }
fi
# Stop and status must see optional services even after a setting is turned off.
profiles=()
[[ ${clinvar:-false} == false && $action != stop && $action != status ]] || profiles+=(clinvar)
[[ ${imaging:-false} == false && $action != stop && $action != status ]] || profiles+=(imaging)
COMPOSE_PROFILES=$(IFS=,; echo "${profiles[*]}")
export COMPOSE_PROFILES
tries=$(setting BETA_WORKER_TRIES)
timeout=$(setting BETA_WORKER_TIMEOUT)
[[ ${tries:-3} =~ ^([1-9]|10)$ && ${timeout:-300} =~ ^[1-9][0-9]{0,3}$ ]] && (( ${timeout:-300} <= 3600 )) || {
    echo "Use 1–10 worker tries and a timeout of 1–3600 seconds (retry_after is 3660)." >&2
    exit 2
}
if [[ $project == aurora-beta-hosted ]]; then
    [[ $state_dir == "$HOME/.local/state/aurora-beta-hosted" && $(setting BETA_PORT) == 8085 &&
        $(setting BETA_URL) == https://aurora.acumenus.net && $(setting BETA_HOST) == aurora.acumenus.net &&
        $(setting BETA_SCHEME) == https && $(setting BETA_BROWSER_PORT) == 443 &&
        $(setting BETA_SECURE_COOKIE) == true ]] || {
        echo 'Hosted beta needs its own private HTTPS configuration.' >&2
        exit 2
    }
    case $action in
        test|baseline|contracts)
            echo 'Never run fixture suites against a hosted workspace.' >&2
            exit 2 ;;
    esac
elif [[ $(setting BETA_PORT) == 8085 || $(setting BETA_SCHEME) != http || $(setting BETA_HOST) != 127.0.0.1 ]]; then
    echo 'Only the approved hosted beta can use HTTPS ingress. Use a separate local project.' >&2
    exit 2
fi
case "$action" in
    validate) beta_compose config --quiet ;;
    build)
        images=(initialize ai web)
        if [[ ${imaging:-false} == true ]]; then
            # Compiling the viewer takes several minutes, so an existing image is reused.
            docker image inspect aurora-ohif-dist:local >/dev/null 2>&1 ||
                docker build -t aurora-ohif-dist:local "$root/docker/ohif"
            images+=(pacs)
        fi
        beta_compose build "${images[@]}" ;;
    stage)
        beta_compose up -d --no-build --pull missing --wait --wait-timeout 240 php ai worker scheduler reverb ;;
    preview)
        # Same image and settings, without binding the host's reverse proxy.
        preview_id=$(beta_compose run --no-deps --rm -d -p 127.0.0.1::8080 web)
        trap 'docker stop --time 5 "$preview_id" >/dev/null' EXIT
        address=$(docker port "$preview_id" 8080/tcp)
        [[ $address =~ ^127\.0\.0\.1:[0-9]+$ ]]
        # Docker can accept a connection before nginx finishes starting.
        # Treat a reset or transient 502 like a refused connection during startup.
        ready=0
        for _ in {1..20}; do
            if curl -fs --max-time 5 "http://$address/api/health/ready" | grep -q '"status":"ready"'; then
                ready=1
                break
            fi
            [[ $(docker inspect -f '{{.State.Running}}' "$preview_id") == true ]] || break
            sleep 1
        done
        ((ready == 1)) || { echo "Preview did not reach readiness." >&2; exit 1; }
        curl -fsS "http://$address/login" | grep -q '/build/assets/'
        curl -fsS "http://$address/robots.txt" | grep -q '^Disallow: /$'
        echo "Private release preview passed." ;;
    up)
        beta_compose up -d --no-build --pull missing --wait --wait-timeout 240
        health_check ;;
    check) health_check ;;
    status) beta_compose ps -a ;;
    metrics)
        health_check
        beta_compose exec -T ai python - < "$root/docker/beta/prometheus/check.py" ;;
    contracts)
        health_check
        node "$root/e2e/check-api.cjs" --ai | beta_compose exec -T ai python -m integration.check_spa_routes
        beta_compose exec -T -e AURORA_SYNTHETIC_BETA=true ai python -m pytest --no-cov -q integration ;;
    test|baseline)
        health_check
        [[ $(setting BETA_HOST) == 127.0.0.1 && $(setting BETA_SCHEME) == http ]] || {
            echo 'The fixture suite requires a local synthetic test instance.' >&2
            exit 2
        }
        export BASE_URL="http://127.0.0.1:$(setting BETA_PORT)"
        state_dir=$(cd "$state_dir" && pwd)
        export E2E_AUTH_FILE="$state_dir/playwright/admin.json"
        export E2E_OUTPUT_DIR="$state_dir/playwright/results"
        AURORA_INITIAL_ADMIN_PASSWORD=$(setting BETA_ADMIN_PASSWORD)
        AURORA_REVIEWER_PASSWORD=$(setting BETA_REVIEWER_PASSWORD)
        export AURORA_INITIAL_ADMIN_PASSWORD AURORA_REVIEWER_PASSWORD AURORA_SYNTHETIC_BETA=true E2E_REALTIME=1
        cd "$root/e2e"
        if [[ $action == baseline ]]; then
            export AURORA_BETA_BASELINE=1
            exec ./node_modules/.bin/playwright test tests/baseline.spec.ts --project=chromium --reporter=list --retries=0
        fi
        unset AURORA_BETA_BASELINE
        AURORA_E2E_HISTORY_ID=$(beta_compose exec -T db psql -XqAt -U aurora -d aurora_beta -v ON_ERROR_STOP=1 < "$root/docker/beta/e2e-history.sql")
        [[ $AURORA_E2E_HISTORY_ID =~ ^[0-9]+$ ]] || { echo 'Missing history test fixture.' >&2; exit 1; }
        export AURORA_E2E_HISTORY_ID
        exec ./node_modules/.bin/playwright test --reporter=list --retries=0 ;;
    cardiac-demo)
        health_check
        beta_compose exec -T php php artisan db:seed --class=CardiacDemoSeeder --no-interaction ;;
    backup)
        stamp=$(date -u +%Y%m%dT%H%M%SZ)
        out="$state_dir/backup-$stamp"
        mkdir "$out"
        beta_compose exec -T db pg_dump -U aurora -Fc aurora_beta > "$out/database.dump"
        beta_compose exec -T php tar czf - -C storage/app private public > "$out/files.tar.gz"
        beta_compose exec -T db pg_restore --list < "$out/database.dump" > /dev/null
        tar tzf "$out/files.tar.gz" > /dev/null
        (cd "$out" && sha256sum database.dump files.tar.gz > SHA256SUMS)
        echo "Beta database and files saved in $out" ;;
    restore-test)
        # Only restore into a new, networkless, ephemeral Postgres container.
        # Do not mount existing volumes, even read-only.
        out=${2:-}
        if [[ -z $out ]]; then
            backups=("$state_dir"/backup-*)
            out=${backups[-1]}
        fi
        [[ -f $out/SHA256SUMS ]] || { echo "Run scripts/beta.sh backup first." >&2; exit 2; }
        (cd "$out" && sha256sum --check --strict SHA256SUMS)
        image=$(beta_compose images -q db)
        [[ -n $image ]] || { echo "The beta database image must be present." >&2; exit 2; }
        restore=$(docker run --rm -d --network none --tmpfs /var/lib/postgresql/data \
            -e POSTGRES_USER=aurora -e POSTGRES_DB=aurora_restore \
            -e POSTGRES_HOST_AUTH_METHOD=trust "$image")
        trap 'docker stop --time 5 "$restore" >/dev/null' EXIT
        for _ in {1..60}; do
            docker exec "$restore" pg_isready -q -h 127.0.0.1 -U aurora -d aurora_restore && break
            sleep 1
        done
        docker exec -i "$restore" pg_restore --exit-on-error --no-owner -U aurora -d aurora_restore < "$out/database.dump"
        counts=$(docker exec "$restore" psql -XqAt -v ON_ERROR_STOP=1 -U aurora -d aurora_restore \
            -c "SELECT (SELECT count(*) FROM app.users), (SELECT count(*) FROM clinical.patients),
                       (SELECT count(*) FROM public.migrations)")
        IFS='|' read -r users patients migrations <<< "$counts"
        ((users >= 2 && patients > 0 && migrations > 0)) || { echo 'Incomplete restore.' >&2; exit 1; }
        docker exec -i -u postgres "$restore" sh -ec '
            files=$(mktemp -d)
            tar xzf - --no-same-owner -C "$files"
            test -d "$files/private" && test -d "$files/public"
        ' < "$out/files.tar.gz"
        echo "Restore passed with $users users, $patients synthetic patients, $migrations migrations and both storage trees." ;;
    stop) beta_compose stop ;;
    *) echo 'Unknown action. Run scripts/beta.sh help.' >&2; exit 2 ;;
esac
