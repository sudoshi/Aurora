# Aurora comprehensive application checklist

Reviewed 2026-12-29 against the integrated synthetic beta. The 185 rows include parent summaries and seven phases. Counts of checked rows are **not** a percentage of production readiness. The [GA register](GA-READINESS-PLAN.md) preserves the individual acceptance criteria, including work that needs approval.

- `[x]` marks a capability, decision or test with implementation evidence.
- `[~]` marks remaining site validation, an unmet requirement or a partially complete parent.
- `[ ]` marks outstanding work. `[-]` marks an explicit deferral outside this release.
- Use the [tester guide](../docs/testing/beta.md) for the assigned-account beta at [aurora.acumenus.net](https://aurora.acumenus.net/login), the [verification record](../docs/testing/verification.md) for test results and the [operator checklist](../docs/deployment/ga-operator-checklist.md) for connected work.

The [June snapshot](https://github.com/sudoshi/Aurora/blob/c0558e0/.planning/comprehensive-app-completion-todo.md) retains earlier counts and historical host-specific observations. All new verification is independent of that host and uses generated records.

## 0. Validation And Local Tooling

W0 covers the [toolchain and CI](../CONTRIBUTING.md). Use the verification record for current counts.

- [x] Restore full local validation capability.
  - [x] Install the frontend from its lockfile.
  - [x] Install E2E dependencies and the Chromium browser.
  - [x] Resolve the backend lockfile in a clean PHP 8.4 environment.
  - [x] Create a Python 3.12 environment separate from the historical virtual environment.
  - [x] Install the backend dev toolchain, including Pest, PHPUnit, Pint and Larastan.
  - [x] Rebuild with `scripts/bootstrap-ai.sh`, `ai/requirements.txt` and `ai/requirements.lock`. Verify dependency consistency.
  - [x] Document the supported disposable backend test command.
  - [x] Use Docker for the database, PHP suite and integrated beta. Support host frontend and Python checks.

- [~] Maintain green validation on the integrated checkout. Confirm hosted CI after publication.
  - [x] Run `npm --prefix frontend run typecheck` and lint.
  - [x] Run the frontend unit suite with coverage thresholds.
  - [x] Build standard and synthetic versions of the web application.
  - [x] Resolve browser-navigation and duplicate test-server setup warnings in frontend tests.
  - [x] Run `scripts/test-backend.sh` against a private PostgreSQL test instance with a fresh key.
  - [x] Run `python -m pytest tests` in the locked Python 3.12 environment with whole-package coverage.
  - [x] Exercise the integrated beta through Chromium using `scripts/beta.sh test` with retries disabled.
  - [x] Validate the saved browser state before reusing it. Keep the state private and outside version control.

## 1. Imaging Productization

W4 and W14 cover [viewer testing](../docs/testing/ohif-viewer.md) and [ingestion policy](../docs/imaging-ingestion-policy.md). Past corpus observations do not describe the synthetic seed.

- [x] Verify the optional imaging viewer on generated CT studies. Keep the shared archive disconnected in the beta.
  - [x] Exercise the read-only gateway with a synthetic archive and a scoped viewer session.
  - [x] Preserve historical archive ingestion as a past event. No live archive is indexed in the beta.
  - [x] Indexed Orthanc studies return `status=indexed` and
    `wadors_uri=/orthanc/dicom-web`.
  - [x] `POST /api/imaging/studies/{id}/index-series` is implemented against
    Orthanc.
  - [x] Study and series response aliases were normalized for frontend
    compatibility.
  - [x] Skipped-study CSV reporting was added to
    `dicom/sync_orthanc_to_aurora.py`.
  - [x] Backend coverage exists for indexed study metadata and Orthanc-backed
    series indexing.
  - [x] Playwright imaging smoke opens an indexed study detail and checks the
    OHIF iframe `StudyInstanceUIDs` parameter.
  - [x] Decide policy for 24 blank-DICOM-PatientID MR studies: quarantine,
    manual link, or synthetic research records.
  - [x] Add durable documentation for the blank-PatientID decision in
    `docs/imaging-ingestion-policy.md`.

- [x] Replace or retire remaining user-facing imaging stubs.
  - [x] Implement or remove `POST /api/imaging/studies/index-from-dicomweb`.
  - [x] Define DICOMweb bulk indexing policy: queued idempotent QIDO-RS
    ingestion, not synchronous UI work.
  - [x] Implement or remove `POST /api/imaging/studies/{id}/extract-nlp`.
  - [x] Implement real `GET /api/imaging/features`.
  - [x] Return frontend-compatible population analytics arrays from
    `GET /api/imaging/analytics/population` while retaining legacy distribution
    maps.
  - [x] Implement persistent imaging criteria list/create/delete.
  - [x] Implement or remove `POST /api/imaging/import-local/trigger`.
  - [x] Define local DICOM import policy: allowlisted queued import only, with
    run status and file-level skip/error capture.
  - [x] Implement or remove `POST /api/imaging/studies/auto-link`.
  - [x] Define auto-link policy: deterministic identifier matches only; blank
    PatientID studies remain quarantined/manual-review.
  - [x] Persist `POST /api/imaging/patients/{personId}/response-assessments`
    instead of returning an `id: 0` response.
  - [x] Implement or remove `POST /api/imaging/studies/{id}/ai-extract`.
  - [x] Implement or remove `GET /api/imaging/studies/{id}/suggest-template`.
  - [x] Retire frontend stub-success behavior for deferred DICOMweb indexing,
    local DICOM import, auto-link, NLP extraction, AI measurement extraction,
    and template suggestion actions.
  - [x] Hide frontend controls for any endpoint intentionally deferred.
  - [x] Add regression tests that fail if a user-facing imaging action returns
    stub success.
  - [x] Normalize imaging measurement create/list/timeline contracts so
    frontend-entered names, body sites, laterality, target lesion numbers,
    series IDs, algorithm names, and confidence values round-trip.

- [x] Improve imaging backend structure and performance.
  - [x] Split the 1,651-line `ImagingController` into narrower controllers or
    services.
  - [x] Replace per-study measurement/segmentation count queries with
    eager-loaded counts.
  - [x] Add query-count or performance tests for study listing.

## 2. Imaging AI And Measurements

W5 requires visible provenance. An analysis from a validated real model is outside this release.

- [~] Replace mock AI segmentation with production-capable execution.
  - [x] AI service exposes imaging endpoints for segmentation, volumetrics,
    response assessment, and feature extraction.
  - [x] RECIST/Lugano/Deauville/RANO-style rule logic exists in the AI response
    assessment service.
  - [-] Replace mock segmentation structures in `segmentation_service.py` with
    an actual model path, for example TotalSegmentator or nnU-Net.
  - [-] Define sync vs queued execution for large DICOM studies.
  - [-] Persist segmentation, volumetric, and extracted-feature outputs in
    Laravel tables.
  - [-] Add job status, retries, error states, and audit metadata.
  - [x] Distinguish clinician-entered measurements from computed measurements
    in API payloads and UI.
  - [-] Add model/service tests for real image-analysis execution boundaries.

## 3. FHIR / OMOP Interoperability

W6 covers [adapter contracts and the HL7 validator](../docs/interop/clinical-adapters.md).

- [x] Implement the interoperability spine.
  - [x] `ClinicalDataAdapter` contract exists.
  - [x] `ManualAdapter` implements patient profile, search, imaging, genomics,
    notes, visits, conditions, medications, procedures, observations, and labs.
  - [x] `PatientService` delegates profile/search to an adapter.
  - [x] Replace the `FhirAdapter` throwing stub with complete local read
    projections.
  - [x] Replace the `OmopAdapter` throwing stub with complete local read
    projections.
  - [x] Add adapter selection/configuration so the app can use FHIR or OMOP
    intentionally rather than manual-only defaults.
  - [x] Add contract tests for adapter output shapes consumed by patient profile,
    search, notes, imaging tabs, and genomics tabs.
  - [x] Cover the three adapters, Abby and decision inputs. Cohort summaries currently read local tables directly. Require new contract tests when a cohort tool consumes an adapter.
  - [x] Define and implement the first outbound emit path: FHIR Genomics report
    export as a FHIR R4 Bundle with `DiagnosticReport` and variant
    `Observation` resources.

## 4. Genomics Upload And Annotation Pipeline

W6 and W9 cover import validation and [ClinVar](../docs/interop/clinvar.md). VCF, delimited files and a bounded FHIR R4 JSON subset are supported. Review partial parses before importing. The historical import operation name refers to local clinical rows and grants no OMOP write access.

- [x] Complete upload-to-variant processing.
  - [x] `GenomicUpload` model/table/factory exists.
  - [x] Upload list/create/show/delete endpoints use real file storage and DB
    persistence.
  - [x] `GenomicCriteria` model/table/factory exists.
  - [x] Genomic criteria list/create/update/delete endpoints are persistent.
  - [x] Genomics stats count persisted uploads.
  - [x] Global ClinVar status/search/sync endpoints exist.
  - [x] OncoKB treatment parsing and gene-drug interaction upsert logic exists.
  - [x] Implement upload-level `matchPersons` instead of returning zero counts.
  - [x] Implement upload-level `importToOmop` instead of synthetic
    `stub.vcf` data.
  - [x] Implement upload-level `annotateClinVar` instead of zero-count no-op.
  - [x] Add parser/import tests for VCF/CSV happy paths, malformed files,
    duplicate variants, and unmatched samples.
  - [x] Update frontend upload detail states so no no-op pipeline action appears
    successful.

## 5. Realtime Collaboration

W1 covers [Reverb, acknowledgement, polling and catch-up](../docs/deployment/realtime-reverb.md).

- [x] Wire real-time collaboration infrastructure.
  - [x] Commons APIs, pages, hooks, and UI modules exist.
  - [x] Frontend hooks are written for channel subscription, presence,
    notification listening, and typing whispers.
  - [x] Replace `frontend/src/lib/echo.ts` stub with Laravel Echo/Reverb or
    Soketi initialization.
  - [x] Configure `/broadcasting/auth` and private/presence channel
    authorization.
  - [x] Broadcast messages, replies, reactions and notifications. Presence uses the presence channel and typing uses client whispers.
  - [x] Add graceful polling fallback when real-time transport is unavailable.
  - [x] Exercise multi-user live messages, replies, presence and notification delivery with two Playwright clients.

## 6. Federation, Matchmaker, And Beacon

W8 and W9 cover [federated aggregation](../docs/federation/compose-smoke.md), [opt-in](../docs/interop/discovery-consent.md) and [disclosures](../docs/interop/disclosure-log.md). Exchange is disabled by default.

- [x] Complete federated discovery.
  - [x] Federation relay service exists.
  - [x] Federation relay health, peer registration, fan-out, de-identification,
    and k-anonymity scaffolding exist.
  - [x] Replace `/federation/respond` empty-result stub with local similarity
    query execution.
  - [x] Add peer registration/configuration workflow and operational docs.
  - [x] Add audit logs and institution policy controls for federated queries.
  - [x] Run the isolated two-site exporter, relay and AI integration tests. Neither site has a real peer or patient.

- [~] Productize rare-disease discovery standards.
  - [x] MME peer/match models and migrations exist.
  - [x] MME inbound `/api/mme/v1/match` route exists.
  - [x] MME outbound search and persisted match listing exist.
  - [x] Beacon v2 public discovery endpoints exist.
  - [x] Beacon genomic variant boolean/count query exists.
  - [~] Configure approved MME peers after agreements are recorded. Separate opt-in, withdrawal, direction and disclosure controls are implemented.
  - [x] Expand Beacon filtering terms beyond an empty response.
  - [x] Decide Beacon record/count access tiers and k-anonymity policy.

## 7. AI Decision Intelligence

W7 covers [review instrumentation](../docs/ai/decision-quality.md). No recording or transcription is active.

- [~] Complete decision intelligence beyond slice 1.
  - [x] Laravel decision draft proxy exists.
  - [x] Test the FastAPI draft response contract with fake retrieval and providers. External drafting stays off in the beta.
  - [x] BioMCP retrieval integration exists for articles, trials, and variants.
  - [x] Claude decision draft path enforces de-identified context and structured
    JSON response.
  - [x] Laravel `DecisionController` persists AI attribution fields such as
    `ai_generated`, `ai_model`, `ai_confidence`, `ai_sources`, and
    `ai_drafted_at`.
  - [-] Add ambient MDT transcript ingestion with local audio-first defaults.
  - [-] Add diarization and speaker attribution.
  - [-] Convert transcript segments into draft decisions, dissent points,
    follow-ups, and task suggestions.
  - [-] Add clinician review workflow for transcript-derived decisions.
  - [x] Track edit distance, review time, accepted/rejected evidence, confidence
    deltas, and decision-quality instrumentation.
  - [-] Add privacy and retention controls for audio/transcripts.

## 8. Rare Disease Follow-Ons

W9 covers [the rare-disease decisions](../docs/interop/rare-disease.md).

- [~] Deepen rare-disease support after the foundation slice.
  - [x] Diagnostic odyssey backend and worklist exist.
  - [x] Phenotype feature capture exists.
  - [x] HPO search proxy and frontend autocomplete exist.
  - [x] Phenopacket import/export surfaces exist.
  - [x] ACMG/AMP points engine exists.
  - [x] Variant canonicalization/reanalysis alert surfaces exist.
  - [x] ClinGen Allele Registry service exists.
  - [x] ClinGen Gene-Disease Validity service/configuration exists.
  - [x] VRS ID service exists and degrades to null when AnyVar is unavailable.
  - [x] Provision VRS/SeqRepo/UTA or formally defer computed VRS IDs behind
    CAID-only identity.
  - [~] Schedule GDV as a second change source in connected mode. A successful real feed run is still required.
  - [x] Defer a TSV evaluation-date supplement until a use case requires it. Keep the sync date distinct.
  - [x] Add an [isolated Phen2Gene CLI](../docs/interop/phen2gene.md) with a generated reference test. Keep it disconnected from the website.
  - [x] Document rare-disease data-sharing consent for MME/Beacon participation.

## 9. First Non-Rare Population Pack

W10 covers [the optional Heart Team demo](../docs/interop/cardiac-demo.md).

- [x] Build the Cardiac Heart Team / TAVR pack.
  - [x] Board-template engine fields exist.
  - [x] Cases are bound to board templates.
  - [x] Template-driven case form fields and state handling exist.
  - [x] Demo cardiac/heart-team clinical content exists in seed data.
  - [x] Define TAVR case template, candidacy rubric, agenda, and state machine.
  - [x] Add structured decision schema for candidacy, optimization, and
    procedural planning.
  - [x] Capture typed risk and optimization inputs for review, including frailty and pulmonary data. Compute no risk score.
  - [x] Reuse imaging, task, and decision infrastructure for episode-of-care
    follow-through.
  - [x] Add tests and demo walkthrough for the TAVR pack.

## 10. Deployment, Operations, And Security Hardening

W2, W3, W11 and W13 cover [operational checks](../docs/deployment/beta.md) and [promotion gates](../docs/deployment/ga-operator-checklist.md). The connected deployment script is separate from the beta workflow.

- [~] Harden runtime operations and rehearse the remaining connected-site checks before promotion.
  - [x] Serve compiled static assets on the connected nginx path and from a standalone image in the beta.
  - [x] Vite HMR is behind explicit development compose/nginx path.
  - [x] Deploy script builds frontend, copies assets, restarts runtime, and
    checks served HTML for built asset references.
  - [x] Deploy script stops a leftover dev Vite container before production
    static serving.
  - [x] Upgrade the Laravel lock and enforce Composer audit. The backend release target is PHP 8.4.
  - [x] Replace the raw IP-wide API throttle with an auth-first named
    `throttle:api` limiter on protected routes; authenticated SPA/E2E traffic
    now keys by user ID at 300 requests/minute while guests remain at
    60 requests/minute.
  - [x] Move Orthanc nginx credentials out of hardcoded base64 headers into env
    substitution or Docker secrets.
  - [x] Mark `docker-compose.prod.yml` as legacy. Use the standalone synthetic Compose file for testing.
  - [x] Add health checks for Orthanc, AI, federation, queues, and sync
    freshness.
  - [x] Add admin-visible stale/error states for OncoKB, ClinVar, ClinGen,
    DICOM sync, and AI services.
  - [x] Add CI checks for backend, frontend, AI, and E2E smoke paths.
  - [x] Enforce whole-package AI, backend and web coverage thresholds in CI.

## 11. Planning And Documentation Hygiene

See [state](STATE.md), [roadmap](ROADMAP.md) and [the change record](../docs/devlog.md).

- [x] Keep planning docs coherent.
  - [x] `.planning/ROADMAP.md` reflects current post-stabilization roadmap.
  - [x] `.planning/STATE.md` reflects current milestone and known follow-ups.
  - [x] `docs/devlog.md` records recent imaging/static-serving closeouts.
  - [x] This comprehensive completion TODO exists at
    `.planning/comprehensive-app-completion-todo.md`.
  - [x] Retire the March-only scope in `.planning/PROJECT.md`.
  - [x] Retire superseded concerns in `.planning/codebase/CONCERNS.md`.
  - [x] Reconcile the project overview with the current beta boundary.
  - [x] List remaining risks, controls and evidence in the current concerns register.
  - [x] Keep the historical imaging quick plan in version control.
  - [x] Keep `dicom/pathology_download_plan.md` as a historical plan.
  - [x] Add a devlog entry whenever each remaining tranche closes.

## 12. Large-File Refactoring And Maintainability

W14 records the splits. The numbers below are historical size estimates before extraction.

- [x] Reduce highest-risk large files once behavior is stable.
  - [x] Split `backend/app/Http/Controllers/ImagingController.php`
    (1,651 lines).
  - [x] Split `frontend/src/features/patient-profile/components/PatientTimeline.tsx`
    (938 lines).
  - [x] Split `frontend/src/features/commons/api.ts` (835 lines).
  - [x] Split `frontend/src/features/cases/pages/CaseDetailPage.tsx`
    (791 lines).
  - [x] Split `frontend/src/components/layout/AbbyPanel.tsx` (690 lines).
  - [x] Split `frontend/src/features/genomics/pages/GenomicsPage.tsx`
    (648 lines).
  - [x] Split `frontend/src/features/imaging/pages/ImagingPage.tsx`
    (713 lines).
  - [x] Add focused unit tests for extracted pure functions and child
    components.

## Recommended Execution Order

- [x] Phase A covers local validation and repeatable commands.
- [x] Phase B implements or disables incomplete imaging actions.
- [x] Phase C covers adapters and genomic upload processing.
- [x] Phase D covers realtime collaboration and the local federation responder.
- [-] Phase E covers ambient decision intelligence. This is outside GA.
- [~] Phase F includes rare-disease follow-ons and the cardiac pack. The offline catalog and isolated prioritizer work with examples. Live feed confirmation remains open.
- [~] Phase G covers operations and documentation. Site promotion requires the operator checklist.
