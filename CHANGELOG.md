# Aurora changes

## 2026-12-30 · Example scans

### For testers

- Twelve synthetic studies now open a real scan in the viewer: CT, MRI and PET-CT. Each is a public scan of a **different person**, labelled with what it shows, its source and its licence. It does not show the patient's findings. Measurements drawn on it are not saved.
- Other studies still say that no images are stored.

### For maintainers

- Set `BETA_IMAGING_ENABLED=true` to start the read-only gateway. It serves only the listed scans from a shared Orthanc. See [example scans](docs/deployment/hosted-beta.md#example-scans).
- A ClinVar import now refreshes the table's statistics itself, which keeps broad searches fast.

## 2026-12-29 · Redesign, 43 records and a connected assistant

### For testers

- Every screen has been rebuilt, and every capability can be reached from the sidebar or search. The [handbook](docs/handbook/aurora-handbook.pdf) explains each one.
- All 43 synthetic patients now have full histories, a case, discussion and a decision.
- Abby has her portrait and answers through Google Gemini on the hosted site. Chat, summaries, decision drafts, genomic briefings and variant explanations work there. Questions and synthetic records go to Google, which may use them to improve its products. Never enter real patient or personal information.

- The ClinVar reference is connected. All 4.6 million current entries can be searched by gene, protein change, disease, VCV or rs number, and PS1 and PM5 evidence now uses them.

### For maintainers

- Set `BETA_CLINVAR_ENABLED=true` to download ClinVar each week on a separate worker. The import now also loads ClinVar's titles, because the VCF has no protein changes, and writes only the entries that changed. See [ClinVar](docs/deployment/hosted-beta.md#clinvar).
- Set `BETA_GEMINI_API_KEY` in the private `runtime.env` to connect the model, and rebuild. Without it, model features stay off. See [the hosted beta](docs/deployment/hosted-beta.md#the-ai-model).
- Migration `2026_12_29_233000_create_ai_usage` adds a table of token counts for the daily limits. It holds no questions or answers.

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
