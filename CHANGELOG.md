# Aurora changes

## 2026-12-29 · Internal synthetic beta

The [hosted site](docs/deployment/hosted-beta.md) is open to assigned internal testers. This release uses generated records and isolated storage. The June tag `v2.0.0-ga` predates the beta work. This entry does not create a new public version.

### For testers

- Sign in with an assigned account, complete a required password change and use the [interactive worksheet](docs/testing/Aurora-Beta.html) or [text walkthrough](docs/testing/beta.md).
- Search, page patient histories and export all events from the selected domain. Partial-history views identify what is loaded.
- Find a fictional patient by name or MRN, invite a teammate by display name, schedule a session, capture a vote, record a follow-up and walk through the synthetic Cardiac Heart Team example.
- Use live Commons messages, threads, presence and authenticated attachments. A failed file transfer can be retried without posting the message twice. Notification preferences are saved without sending external messages.
- Review study metadata, recorded variant classifications, build-aware uploads, skip summaries, structured-record similarity and an offline set of 147 example phenotype terms. Remote inference and external discovery remain off.

### For maintainers

- Added independent Docker services, queue and scheduler heartbeats, private metrics, backup verification and [operator procedures](docs/deployment/release-process.md).
- Aligned client contracts and generated OpenAPI with routes and access requirements. Added focused authorization, ingestion, interoperability, performance, browser and accessibility checks.
- Corrected model and data provenance, missing-value behavior and handling of unsupported analysis. Record-based calculations have explicit [limits](docs/ai/response-comparisons.md).
- Introduced case and channel scoping, private attachment delivery, discovery grants and append-only disclosure records. The optional image viewer and federation use separate isolated fixtures.
- Updated dependencies, required workflow checks and planning records. Review [verification](docs/testing/verification.md), [retention](docs/deployment/data-retention.md) and [remaining release decisions](.planning/GA-READINESS-PLAN.md) before an upgrade.
