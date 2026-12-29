# Aurora

Aurora is a research workspace for multidisciplinary case review. Teams can explore a patient timeline, assemble a case, run a meeting, record decisions and votes, and track follow-up work. Commons links team discussions to those records.

**[Open the internal beta](https://aurora.acumenus.net/login)** with an assigned test account. Use generated patients and fictional test accounts only. Keep real patient information, clinical images, identifying free text and personal documents out of this environment. Research use only.

[Beta readiness](docs/BETA-READINESS.md) · [Tester worksheet](docs/testing/Aurora-Beta.html) · [Tester guide](docs/testing/beta.md) · [Hosted operator guide](docs/deployment/hosted-beta.md) · [Completion checklist](.planning/comprehensive-app-completion-todo.md)

## Run a private beta

From a checkout on a machine with Docker Engine, Compose v2, Bash, curl and OpenSSL, run the following commands.

```bash
scripts/beta.sh init
scripts/beta.sh validate
scripts/beta.sh build
scripts/beta.sh up
scripts/beta.sh check
scripts/beta.sh status
```

Open [the local sign-in page](http://127.0.0.1:8185/login). The [operator guide](docs/deployment/beta.md#accounts) describes first sign-in and assignment. The script keeps generated configuration outside the repository. To stop the services and keep the data, run `scripts/beta.sh stop`.

The stack has its own PostgreSQL database, Redis, queue worker, scheduler, Reverb server, Laravel API, AI service and static web application. It uses no host patient database, PACS, external mail provider, model account or federation peer. Registration is closed. Real-time updates use the local server with a polling fallback.

## What to test

| Workflow | What to expect |
|---|---|
| Case and meeting | Create a case, assign team members, add an agenda entry, vote on a proposal, close a follow-up and end the session. Access depends on the user and the case. |
| Profiles and imaging | Search the synthetic roster, open a timeline, review study metadata and record manual measurements. The external image viewer is disconnected. |
| Genomics | Upload a synthetic file, inspect skips and duplicate counts, match the specimen, import and review. Unknown assemblies stay unknown. Cohort summaries describe recorded events. |
| Commons | Open two different accounts in separate browser profiles. Test chat, presence, threads, reactions, attachments and notification preferences. Email and SMS delivery are off. |
| AI | Check unavailable states and retries. Drafting with external models is disabled in this build. Simulated imaging output never qualifies as a real measurement. |
| Operations | Check service status, worker and scheduler heartbeats, private metrics, backups and an isolated restore. |

## Repository map

| Path | Responsibility |
|---|---|
| `backend/` | Laravel 12, PHP 8.4, Sanctum, Reverb, application and clinical schemas |
| `frontend/` | React, TypeScript, React Router, TanStack Query, Tailwind and Vite |
| `ai/` | FastAPI, local service integrations, similarity and model attribution |
| `federation/` | Optional aggregate discovery service and isolated two-site fixtures |
| `e2e/` | Playwright browser suites and route contract checks |
| `docker/beta/` | Self-contained beta image definitions and operational checks |

## Engineering references

- [Contributing and tests](CONTRIBUTING.md) and [verification record](docs/testing/verification.md)
- [Architecture and trust boundaries](docs/architecture/beta.md), [data handling](docs/security/data-handling.md) and [security reporting](SECURITY.md)
- [OpenAPI contract](docs/api/openapi.md), [clinical adapters](docs/interop/clinical-adapters.md), [ClinVar](docs/interop/clinvar.md) and [federation](docs/federation/README.md)
- [Deployment variants](docs/deployment/README.md), [release procedure](docs/deployment/release-process.md) and [changelog](CHANGELOG.md)
- [GA plan and remaining approvals](.planning/GA-READINESS-PLAN.md)

## License

Proprietary. Copyright 2026 Acumenus, Inc. All rights reserved.
