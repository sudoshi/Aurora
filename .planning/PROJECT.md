# Aurora project overview

Reviewed 2026-12-29. Aurora supports multidisciplinary case review for research. A tester can build a case from a synthetic patient, collect findings, work with a team, schedule a review, propose and vote on a decision, and track follow-up. See the [current state](STATE.md) and [architecture](../docs/architecture/beta.md).

## Active release boundary

The private beta uses an independent PostgreSQL database, Redis, a worker and scheduler, Reverb, the Laravel API, the compiled React application and a local FastAPI service. The web endpoint binds to loopback. The [approved site](../docs/deployment/hosted-beta.md) adds an Apache HTTPS proxy at `aurora.acumenus.net`. Every participant sees a synthetic-data notice and research-use labeling. Assigned accounts replace self-enrollment in that environment. Standard registration and mandatory password changes retain their existing flow.

The trial includes local patient and study metadata, uploaded synthetic genomic variants, local analyses, Commons and a Heart Team board. The ordinary beta cannot query an external PACS, send email, contact model providers or share records with other institutions. Dedicated offline integration tests exercise the optional image viewer and two-site aggregate exchange.

## Engineering decisions

- Patient access follows the shared research workspace model in [the threat model](../docs/security/threat-model.md). Team membership or appropriate authority limits case content. Sessions expose only the case detail the viewer may read.
- Unknown builds remain unknown. Variant annotation requires a matching build and an active reference row. Import summaries retain skipped and duplicate counts.
- Service boundaries use explicit configuration. The web application authenticates to FastAPI separately from user and relay credentials. Unsupported or unavailable capabilities must state what happened.
- Manual, FHIR and OMOP modes project local data. OMOP vocabulary tables are read-only. Identity and export boundaries require institutional review before any real-data use.
- Evidence review is a human action. Measured editing and confidence differences are workflow observations. No algorithm in this beta is approved to direct patient care.

## Planning sources

The [product checklist](comprehensive-app-completion-todo.md) and [GA register](GA-READINESS-PLAN.md) serve different release scopes. The [roadmap](ROADMAP.md) orders them. The [devlog](../docs/devlog.md) retains previous work. The March requirements and June state are historical baselines.
