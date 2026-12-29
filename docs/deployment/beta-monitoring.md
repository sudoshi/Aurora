# Monitoring and worker response

Use `scripts/beta.sh status`, `check` and `metrics` first. The scheduler dispatches an internal heartbeat each minute. A worker that cannot consume jobs will eventually report unhealthy even when its process is still running. In the synthetic stack external refresh schedules are absent.

| Alert condition | Route | First check |
|---|---|---|
| Service scrape, dependency or heartbeat down for 2 minutes | On-call | Database availability, Redis, worker and scheduler statuses |
| More than 50 queued jobs for 10 minutes | Operations | Worker subscriptions and oldest job age |
| Job count or metric storage unavailable for 3 minutes | Operations | Redis and database connectivity |
| Final job failure in the last 5 minutes | Operations | Failure record, request ID and idempotency of the operation |
| Connected reference stale or failed for 30 minutes | Data steward | Source availability, previous completed refresh and run log |
| More than 5% API 5xx responses for 5 minutes, at least 20 requests in the window | On-call | First failing revision and correlated request IDs |
| Reverb unreachable for 2 minutes | Operations | Proxy upgrade path, origin and fallback polling |

[Alertmanager routing](../../docker/beta/prometheus/alertmanager.yml) groups by alert, job, instance, source and role. Critical issues repeat after 30 minutes. Other alerts repeat after four hours. Receiver definitions deliberately contain no contact details. This repository does not send notifications to a person.

## Slow sign-in or save operations

A readiness response tests basic service availability. A storage stall can still block session or audit writes. If multiple users report delayed saves, pause new sessions and avoid repeated submissions. Check the original record before resending anything. Capture the time, request ID and elapsed time, without copying request bodies.

For the hosted beta only, inspect aggregate waits and storage pressure without printing queries or record data.

```bash
cat /proc/pressure/io
iostat -xzy 1 3
docker exec aurora-beta-hosted-db-1 psql -X -U aurora -d aurora_beta -c \
  "SELECT wait_event_type, wait_event, count(*) FROM pg_stat_activity
   WHERE datname = current_database() AND state = 'active' GROUP BY 1, 2"
```

Correlate wait events, web and worker health with the affected time. In the [rehearsal incident](../testing/performance.md), WAL flush delays coincided with full PHP pools. Escalate recurrent delays to the host operator. Preserve write durability, audit recording and backups. Once latency recovers, verify a write and reload with a designated synthetic account in the rehearsal environment before continuing. Do not replay the fixture suite against the hosted site.

## Worker procedure

The beta uses Redis and consumes `default,genomics,imaging`. `BETA_WORKER_TRIES` defaults to 3 and allows 1–10. `BETA_WORKER_TIMEOUT` defaults to 300 seconds and allows 1–3,600. Jobs can override both values. The ClinVar job has one attempt and a one-hour limit. The queue reservation is 3,660 seconds. Keep the shutdown grace period above the longest active job. The worker periodically recycles, and Compose restarts it unless stopped.

On a private terminal, select the exact beta project and run the read-only checks below. Use the state directory and project from [first start](beta.md).

```bash
project=${AURORA_BETA_PROJECT:-aurora-beta}
state=${AURORA_BETA_STATE:-${XDG_STATE_HOME:-$HOME/.local/state}/aurora-beta}
beta_artisan() {
    docker compose -p "$project" --env-file "$state/runtime.env" -f docker-compose.beta.yml exec -T php php artisan "$@"
}
beta_artisan schedule:list
beta_artisan queue:failed
```

Treat job exceptions as sensitive. Record the ID and failure class privately. Identify the operation, check whether any writes committed and fix the cause before retrying. For an approved, repeatable operation only, retry that individual ID with `beta_artisan queue:retry <id>`. Validate the expected row, absence of duplicates and recovery of the heartbeat. Never retry every job as a diagnostic. A failed evidence update requires a steward review of the last good release before another import.
