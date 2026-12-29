# Private metrics

`scripts/beta.sh metrics` checks the running web application, parses Prometheus exposition inside the private network and verifies the dependency and heartbeat values. The beta web listener returns 404 for `/api/metrics`. The scraper uses `web:8081/api/metrics` and `ai:8100/internal/metrics`. Both use the private metrics token. Keep it separate from service identities.

## Signals

| Signal | Interpretation |
|---|---|
| `aurora_up`, `aurora_dependency_up` | API is responding, PostgreSQL, Redis and cache probes |
| `aurora_heartbeat_up` | Worker and scheduler have written a heartbeat in the last 150 seconds |
| `aurora_reverb_up` | Configured listener is reachable. The two-browser check separately proves message delivery. |
| `aurora_queue_pending_jobs`, `aurora_failed_jobs` | Current queue and failed-job counts, or -1 if unreadable |
| `aurora_jobs_failed_total` | Counter for jobs reaching final failure |
| `aurora_metrics_store_up` | Health of the Redis request counters |
| `aurora_http_requests_total`, `aurora_http_duration_seconds` | PHP response class and elapsed time histogram |
| `aurora_ai_duration_seconds`, `aurora_evidence_duration_seconds` | Service and evidence latency histograms by response class or source/outcome |
| `aurora_sync_fresh` | 1 for healthy, 0 for stale or failed, -1 when no usable baseline exists |

Sample queries for five-minute windows follow.

```promql
histogram_quantile(0.95, sum by (le) (rate(aurora_http_duration_seconds_bucket[5m])))
sum(rate(aurora_ai_duration_seconds_count{status="5xx"}[5m])) / sum(rate(aurora_ai_duration_seconds_count[5m]))
sum by (source) (rate(aurora_evidence_duration_seconds_count{outcome="error"}[5m]))
increase(aurora_jobs_failed_total[5m])
```

PHP counters and histograms share Redis across workers. AI metrics are process-local. The beta runs one FastAPI process. Counters can reset on restart. Avoid user IDs, patient IDs, questions and full URLs as labels.

## Validate and connect

Run `scripts/check-monitoring.sh` to validate [collector configuration](../../docker/beta/prometheus/prometheus.yml), rule syntax, timed examples and alert routing with no network access inside the check containers. The script may need to fetch the validation images. It starts no monitoring service.

A site collector needs private network access and a read-only token file mounted at `/run/secrets/metrics_token`. Use the sample profile `synthetic` while sources are intentionally disconnected. Only a site expecting reference updates should use the `connected` label. Add approved Alertmanager destinations in private configuration and test receipt separately. See the [response guide](beta-monitoring.md).
