# Installation and operation

Choose an environment before running a command. Aurora has two separate deployment paths and one historical reference file.

| Target | Entry point | Database and assets |
|---|---|---|
| Local synthetic beta, demonstrations and E2E | [Beta guide](beta.md) and `scripts/beta.sh` | Dedicated database container and named volumes. The static build lives inside the web image. |
| [Hosted synthetic workspace](hosted-beta.md) | `scripts/hosted-beta.sh` from a frozen source directory | Independent project and generated settings. Apache sends HTTPS and WSS traffic to the loopback listener on 8085. |
| Existing host installation | Approved change window, `docker-compose.yml` and `deploy.sh` | Host database, private Laravel environment and existing site configuration. The SPA is served from `backend/public/build`. |
| Historical standalone production design | `docker-compose.prod.yml` | Reference only. Neither supported entry point selects this file. |

## Private beta from zero

The [private beta instructions](beta.md) cover everything from generating an isolated environment to testing recovery. For verification see [the release record](../BETA-READINESS.md). Keep the existing site's database, certificates, OIDC provider, PACS, environment and storage out of the exercise.

## Existing host installation

Only use this path with explicit deployment approval and a reviewed target. A reverse proxy can make a loopback listener public immediately. Port 8085 currently belongs to the hosted synthetic service. An existing-host deployment on this machine would need a separate approved target or cutover. Never start both on the same port. Verify both the HTTP and WebSocket routing before opening access.

1. Confirm the exact release revision, clean checkout and image references. Verify the [GA operator checklist](ga-operator-checklist.md), approved backup and isolated restore. Fail closed if the target database or storage identity is uncertain.
2. Provision the site-specific variables in the approved secret store. Reconcile `backend/.env.example`, `.env.example` and `ai/.env.example` with the environment matrix below. Keep production debug off. Never copy beta settings into the site.
3. Build the PHP runtime, install locked Composer dependencies and verify the selected database and cache configuration. Plan pending schema changes separately. A fresh deployment requires the supporting PostgreSQL extensions and a migration review. Never seed the demo dataset into a populated environment.
4. The host script uses `--frontend` to publish a production SPA build, `--php` for the PHP refresh and `--all` for the combined application rollout. A separate `--db` switch runs pending migrations with force and requires separate authorization. Use the reviewed scoped migration procedure instead for an incremental upgrade.
5. Confirm supervision of the queue worker and exactly one scheduler. In the connected profile the scheduler runs external evidence jobs. Approve those data flows before enabling it. Configure [Reverb](realtime-reverb.md) for the intended origin.
6. Verify readiness, versioned static assets, login, user-level permissions, service status and assigned-user smoke tests on the actual origin. Never use the synthetic mutation suite on a real site. Keep previous assets and configuration until rollback is no longer needed.

## Environment matrix

| Setting group | Synthetic | Connected site |
|---|---|---|
| Environment | `APP_ENV=beta`, debug off, `VITE_SYNTHETIC_BETA=true`, `AURORA_SYNTHETIC_BETA=true` | Production environment, debug off, both synthetic flags unset |
| Identity | Assigned accounts and local session handling | Site owner selects local/OIDC and configures the approved registration and temporary-password delivery process |
| Database | `db:5432/aurora_beta`, `public.migrations`, manual adapter | Approved read/write app and clinical schemas. Keep OMOP read-only. Choose [driver](../interop/clinical-adapters.md). |
| Queue | Private Redis, worker and minute heartbeat | Supervised worker and scheduler. Reservation must exceed maximum job timeout. |
| AI | Internal `AI_SERVICE_TOKEN`, no cloud or evidence credentials | Separate [AI service identity](../ai/service-access.md), named local tag and provider model, approved destinations only |
| Monitoring | Private listener and dedicated metrics token | Protected collector network and approved routing |
| Discovery and imaging | Disabled | Separate per-channel approval, opt-in policy and managed credentials |

[Metrics](metrics.md) · [Worker response](beta-monitoring.md) · [Backup](backup-restore.md) · [Rollback](rollback.md) · [Release process](release-process.md)
