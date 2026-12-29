# Synthetic beta architecture

`docker-compose.beta.yml` defines one self-contained instance. `scripts/beta.sh` supplies a separate Compose project and a private settings file. Build contexts exclude deployment environment files, application storage, dependencies from the host, old Scribe output and local worktrees.

```text
Browser → HTTPS / WSS via Apache for the hosted beta, or local HTTP / WS
  └─ 127.0.0.1:<beta port> → web (nginx, static React build)
       ├─ /api/*, /broadcasting/auth → PHP-FPM → PostgreSQL 17 / pgvector
       │                                     → Redis queue, sessions, cache
       │                                     → FastAPI (application bearer)
       │                                     → Reverb (server events)
       ├─ /app/* → Reverb (WebSocket)
       └─ /storage/avatars/* → read-only avatar volume

Scheduler → minute heartbeat job → Redis → worker → cache heartbeat
Private monitoring → web:8081/api/metrics and ai:8100/internal/metrics
```

Only the web port is published on the loopback interface. The [hosted variant](../deployment/hosted-beta.md) binds it to 8085 behind an HTTPS reverse proxy. Local fixtures use a different port and project. PHP, the worker, the scheduler, Reverb, FastAPI, PostgreSQL and Redis join the internal network. The initializer shares application settings and receives the two seed passwords at creation. The static bundle receives the public Reverb application key, hostname, scheme, browser port and synthetic flag. Keep private values out of all `VITE_*` variables.

## Boundaries that affect the test

- The synthetic marker in the shell and login comes from the build. Laravel checks `AURORA_SYNTHETIC_BETA` independently. A configuration mismatch fails the release check.
- The database is `aurora_beta` on the project's `db` service. The initializer refuses other targets. Real records, shared caches and host PACS connections have no role in a beta rehearsal.
- Laravel authorizes cases and Commons channels, stores audit metadata and forwards only application-authenticated requests to FastAPI. Browser access to FastAPI is unnecessary.
- Reverb handles notification and message events. Laravel owns persistence. On connection recovery the client fetches the latest records and merges by ID.
- Exporters, external evidence refresh, external models, OIDC, email, MME, Beacon and the shared viewer are disconnected. The compute service can return unavailable states without blocking manual review.
- [Federation tests](../federation/compose-smoke.md) and [OHIF tests](../testing/ohif-viewer.md) create separate, disposable environments. Enabling a fixture does not connect a beta site to institutional systems.

## Persistence

| Resource | Location | Recovery |
|---|---|---|
| App, clinical and schema records | Named PostgreSQL volume | Logical database dump |
| Private uploads and public avatars | Separate named storage volumes | File archive |
| Queue, sessions, metrics and temporary drafts | Dedicated Redis volume | Reconcile incomplete jobs and reauthenticate after recovery |
| Build and site settings | Reviewed source and private state file | Preserve separately under operator control |

Read the [data inventory](../security/data-handling.md) and [restore drill](../deployment/restore-drill.md) before planning a migration.
