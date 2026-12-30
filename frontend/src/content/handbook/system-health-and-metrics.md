---
id: system-health-and-metrics
title: System health and metrics
section: Administration and security
order: 1040
route: /admin/system-health
status: available
summary: Public liveness and readiness probes, 11-service admin health checks with sync freshness windows, and Prometheus metrics export.
---

## Purpose

Operators need three distinct observability layers: lightweight unauthenticated probes for load balancers and container orchestrators, a detailed administrator health dashboard covering both infrastructure dependencies and clinical knowledge-base sync freshness, and a Prometheus scrape endpoint for time-series alerting. Aurora implements all three with bounded-cardinality labels so no patient identifiers or request URLs ever enter metrics.

## Using it

1. Open `Administration` from the left sidebar and open `System health` (requires `admin` or `super-admin`), or click `Services needing attention` on the administration overview.
2. Review the 11 monitored services and sync sources (`healthy`, `degraded`, `unknown`, or `down`); the view refreshes every 30 seconds and includes a manual `Check now` button.
3. Click any service row to open its detail drawer with runtime measurements (such as PHP/Laravel versions, Redis stats, queue pending/failed counts, or last sync timestamps).
4. Point container healthchecks at `/api/health` (liveness) and `/api/health/ready` (readiness), and configure Prometheus scraping against `/api/metrics` using the configured bearer token.

## Data

- **Admin health checks (`GET /api/admin/system-health` and `GET /api/admin/system-health/{key}`):** evaluates 11 keys: `backend`, `redis`, `ai`, `queue`, `orthanc`, `federation`, `reverb`, `oncokb_sync`, `clinvar_sync`, `clingen_sync`, and `dicom_sync`.
- **Redis request metrics hash (`metrics:requests:v1` in `RequestMetrics`):** stores only bounded constant keys (`1xx`..`5xx`, `bucket:25`..`bucket:60000`, `bucket:inf`, `microseconds`, and `failed_jobs`).
- **Sync freshness tables:** `clinical.gene_drug_interactions`, `clinical.clinvar_sync_log` and `clinical.clinvar_variants`, `clinical.clingen_gene_validity`, and `clinical.imaging_ingestion_runs` / `clinical.imaging_studies`.

## Method

### Public probes (`HealthController`)

- `GET /api/health` (`live`) returns process status, service name (`aurora-api`), version, and timestamp without touching external dependencies.
- `GET /api/health/ready` (`ready`) probes PostgreSQL (`getPdo()`), Redis (`ping`), and cache write/read (`health:ready`, TTL 5 seconds); returns `ready` (HTTP 200) if all three are `up`, or `degraded` (HTTP 503) if any dependency is `down`.
- The AI service separately exposes unauthenticated `GET /api/ai/health`, returning `status: "ok"` plus `llm: {provider, model, status}`. For `ollama` the status is a live reachability check. For `gemini` it confirms only that a key is set, because a probe would use the daily allowance.

### Admin service and sync-freshness checks (`SystemHealthController`)

- **Infrastructure:** `queue` counts pending jobs across the default queue, `genomics`, `imaging`, and the configured ClinVar queue (`config('services.clinvar.queue')`) via `QueueHealth::pending` plus rows in `failed_jobs` (`degraded` if `failed > 0`); `ai` calls `{ai_base_url}/api/ai/health` (3 s timeout, `healthy` only when both `status == "ok"` and `llm.status == "ok"`); `orthanc` calls `/system` with Basic Auth; `federation` calls `{federation_url}/federation/health`; `reverb` opens a 2-second TCP socket to the configured Reverb host and port.
- **Sync freshness:** each knowledge-base or DICOM sync compares its latest timestamp against a configurable freshness window:

| Sync key | Source table and timestamp | Default freshness window | Status when empty / stale |
|---|---|---|---|
| `oncokb_sync` | `clinical.gene_drug_interactions` (`oncokb_last_synced_at`, fallback `updated_at`) | `30` days | `unknown` if empty, `degraded` if older than window |
| `clinvar_sync` | `clinical.clinvar_sync_log` (`GRCh38`, `papu_only = false`, `status = 'completed'`, `finished_at`) | `30` days | `unknown` if empty, `degraded` if older than window |
| `clingen_sync` | `clinical.clingen_gene_validity` (`last_checked_at`, fallback `updated_at`) | `35` days | `unknown` if empty, `degraded` if older than window |
| `dicom_sync` | `clinical.imaging_ingestion_runs` (`finished_at`, fallback `imaging_studies.updated_at`) | `7` days | `unknown` if empty, `degraded` if older than window |

### Prometheus metrics (`MetricsController` and `RequestMetrics`)

`RecordRequestMetrics` wraps every `/api/*` request (excluding `/api/metrics`, `/api/health`, and `/api/health/*`) when `services.metrics.enabled` is true, timing elapsed microseconds with `hrtime(true)` and recording the status class (`1xx`..`5xx`) and first matching latency bucket in `[25, 50, 100, 250, 500, 1000, 2500, 5000, 15000, 60000, +Inf]` milliseconds. `AppServiceProvider` also listens to Laravel's `JobFailed` event to increment `aurora_jobs_failed_total`.

`GET /api/metrics` emits Prometheus text exposition format `0.0.4` containing `aurora_up`, `aurora_build_info`, `aurora_queue_pending_jobs`, `aurora_failed_jobs`, `aurora_dependency_up`, `aurora_sync_fresh` (`1` healthy, `-1` unknown, `0` degraded/down), `aurora_reverb_up` (when Reverb is configured), `aurora_heartbeat_up` for `scheduler` and `worker` in synthetic beta (requiring a timestamp within `150` seconds via `QueueHealth::hasHeartbeat`), request counters/histograms, `aurora_users_total`, and `aurora_active_cases`. Every probe is individually wrapped in `try/catch` so a downed dependency yields `0` or `-1` instead of breaking the scrape.

## Interpretation

In synthetic beta deployments, `orthanc`, `federation`, and external syncs that are intentionally disconnected will report `degraded` or `unknown` on the System Health dashboard; that reflects expected synthetic isolation rather than an outage of core clinical screens. On `/api/metrics`, `-1` for `aurora_queue_pending_jobs`, `aurora_failed_jobs`, or `aurora_sync_fresh` indicates either an unreachable probe or a sync that has never run, distinct from `0` (healthy zero queue or stale/down sync).

## Limits

- `RequestMetrics` stores cumulative counters in Redis (`metrics:requests:v1`); flushing or restarting non-persistent Redis resets `aurora_http_requests_total` and `aurora_http_duration_seconds` histograms.
- `GET /api/health` and `/api/health/ready` intentionally omit detailed error messages and versions of dependencies; operators must inspect `/api/admin/system-health` or container logs for root causes.

## Access and audit

- `GET /api/health` and `GET /api/health/ready` are public and unauthenticated.
- `GET /api/metrics` is rate-limited to 60 requests per minute (`throttle:60,1`) and requires a dedicated bearer token (`services.metrics.token`, verified with constant-time `hash_equals`); outside `local` and `testing`, an empty token disables the endpoint (HTTP 404).
- `GET /api/admin/system-health` and `GET /api/admin/system-health/{key}` require Sanctum authentication, `RequireAssignedAccount`, and `role:admin|super-admin`.

Related pages: [Audit log](/handbook/audit-log), [AI providers](/handbook/ai-providers), [Data handling and threat model](/handbook/data-handling-and-threat-model).

## Implementation sources

- `backend/app/Http/Controllers/HealthController.php` (`HealthController`)
- `backend/app/Http/Controllers/MetricsController.php` (`MetricsController`)
- `backend/app/Http/Controllers/Admin/SystemHealthController.php` (`SystemHealthController`)
- `backend/app/Services/RequestMetrics.php` (`RequestMetrics`)
- `backend/app/Services/SystemHealth/QueueHealth.php` (`QueueHealth`)
- `backend/app/Http/Middleware/RecordRequestMetrics.php` (`RecordRequestMetrics`)
- `backend/routes/api.php` (health, metrics, and admin system-health routes)
- `ai/app/routers/health.py` (`health_check`)
- `frontend/src/features/administration/pages/SystemHealthPage.tsx` (`SystemHealthPage`)
