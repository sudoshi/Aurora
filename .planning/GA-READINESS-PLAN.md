# Aurora GA readiness plan

Reviewed 2026-12-29. The current candidate is the **isolated synthetic beta**. The [beta entry criteria](../docs/BETA-READINESS.md) and the GA exit criteria below answer different questions. A historical tag, a service listening on a port and a passing mock test do not demonstrate readiness to process patient records.

This register retains all 101 task IDs from the [June plan](https://github.com/sudoshi/Aurora/blob/c0558e0/.planning/GA-READINESS-PLAN.md). Its original acceptance criteria still apply. The [application checklist](comprehensive-app-completion-todo.md) tracks product capabilities. [Verification](../docs/testing/verification.md) records both the isolated rehearsal and the approved site checks. [Machine-readable counts](beta-milestones.json) are derived from the two registers. The [operator checklist](../docs/deployment/ga-operator-checklist.md) covers changes outside a synthetic test workspace.

- `[x]` means the specified implementation or decision is evidenced in this checkout. Where the task itself requires a production event, a synthetic rehearsal earns at most `[~]`.
- `[~]` means implementation or verification remains. `[ ]` means outstanding. `[-]` means explicitly outside the current release. P0 and P1 block GA. P2 and P3 remain tracked even when they do not block the beta.
- Keep OMOP read-only and preserve the [account workflow](../.claude/rules/auth-system.md). Use synthetic fixtures in an independent database. Obtain direct approval for a rollout, host changes, credential rotation, history changes and real-data migrations.
- For each change, claim the smallest file scope in Concord, update the matching ID with evidence and use a focused commit. Run the relevant tests below, the milestone check and the release checks before promotion. Record the result and date in the [devlog](../docs/devlog.md).

## GA exit criteria

- [ ] All P0 and P1 tasks complete, including operator and reviewer decisions.
- [ ] Hosted CI green for the proposed release revision, with lint, type, audit and test failures blocking promotion.
- [x] E2E gates the manual main-branch deployment job. A push alone cannot select that job.
- [ ] Credential incident closed, coordinated history decision recorded and source and history checks complete.
- [~] Running services have health probes and an admin status. Verify all intended production dependencies at the target site.
- [x] Two browser clients demonstrate message, presence and notification delivery. Polling covers disconnected clients.
- [~] Every exposed action succeeds, fails visibly or is unavailable. Retest the connected-only actions before enabling them.
- [~] Restore and rollback instructions exist. A synthetic restore passed. Record an approved site restore and rollback rehearsal.
- [ ] Independent security review and sign-off on data flows, access policy, retention and operational controls.

## W0 — Validation and CI

- [x] **W0-T01 (P1)** Run mypy as a required step. The application type check passes without a job mask.
- [x] **W0-T02 (P1)** Refresh the web dependency tree. npm audit and both web builds pass on the new lock.
- [x] **W0-T03 (P1)** Audit pinned AI and relay dependencies and fail CI on findings.
- [x] **W0-T03b (P1)** Align Pydantic, MCP, FastAPI and Starlette. Resolve the environment from the committed lock.
- [x] **W0-T04 (P0)** Require the browser job on main and pull requests. The deployment job depends on it.
- [x] **W0-T05 (P1)** Build a clean Python 3.12 environment with `scripts/bootstrap-ai.sh`. The dependency check and pytest pass. The script creates `ai/.venv` and preserves existing `ai/venv` directories.
- [x] **W0-T06 (P1)** Enforce 70% coverage for the whole AI package. The full suite includes imaging comparisons, fingerprints, retrieval, memory and agency workflow code.
- [x] **W0-T07 (P1)** Enforce 65% backend coverage. Run Pest with PCOV locally and Xdebug on hosted CI.
- [x] **W0-T08 (P2)** Enforce Vite coverage thresholds on the web suite. Statements and lines require 60%, branches 55% and functions 45%.
- [x] **W0-T09 (P1)** Run Gitleaks against the candidate tree. W2-T03 tracks historical exposure separately.
- [x] **W0-T10 (P2)** Guard Echo initialization and imaging failure assertions in the milestone check. Run the live and disconnected browser tests.

Verify with the [contributor commands](../CONTRIBUTING.md), `python3 scripts/check-milestones.py` and [required jobs](../.github/workflows/ci.yml). Do not infer hosted status from local runs.

## W1 — Realtime collaboration

- [x] **W1-T01 (P0)** Use Laravel Reverb with Echo and Pusher protocol clients. See the [transport decision](../docs/deployment/realtime-reverb.md).
- [x] **W1-T02 (P0)** Configure app credentials, allowed origins, internal publishing and the browser endpoint independently. The isolated stack starts its own server.
- [x] **W1-T03 (P0)** Authorize private channel, user and presence subscriptions. See `backend/routes/channels.php`.
- [x] **W1-T04 (P0)** Dispatch messages, edits, reactions and thread notifications with tested channel and payload names.
- [x] **W1-T05 (P0)** Initialize the real Echo client once per signed-in account. Refetch messages and active replies on acknowledgement and reconnect.
- [x] **W1-T06 (P1)** Expose transport state, poll while disconnected and merge paged replies without losing older messages.
- [x] **W1-T07 (P1)** The [approved HTTPS site](../docs/deployment/hosted-beta.md) runs Reverb behind Apache and nginx. Two independent sign-ins established private subscriptions, presence and typing over WSS. Recheck each additional site.
- [x] **W1-T08 (P1)** Verify broadcasts in Laravel and delivery to two independent browsers, including presence, a reply and notification.

Verify `CommonsBroadcastTest`, `realtimeAndApi.test.ts` and [the two-user test](../e2e/tests/realtime.spec.ts) against the running stack. A single browser rendering its own send does not satisfy W1-T08.

## W2 — Access, privacy and credentials

- [x] **W2-T01 (P0)** Remove the historical Orthanc credential from current templates and instructions. The base proxy returns 404. The optional viewer uses a scoped session and study checks.
- [ ] **W2-T02 (P0)** Coordinate rotation and verification of the exposed historical Orthanc credential with the shared service owner. Keep the shared archive disconnected.
- [ ] **W2-T03 (P1)** Obtain an owner decision and execute coordinated repository history cleanup and collaborator recovery. Current-tree scanning does not resolve historical copies.
- [x] **W2-T04 (P1)** Separate Laravel, Compose, AI and relay example configuration. Use empty external secrets and generate isolated settings outside the checkout.
- [x] **W2-T05 (P1)** Check startup requirements, keep debug disabled in the beta and reject unconfigured service authentication.
- [x] **W2-T06 (P1)** Verify security headers and a separate, bounded viewer content policy. Keep the viewer off in the beta.
- [x] **W2-T07 (P1)** Key normal protected API traffic by authenticated account. Use dedicated thresholds for login and viewer requests.
- [x] **W2-T08 (P1)** Apply case, session, upload and channel scope to reads and mutations. Test access boundaries, dashboard, search, replies, attachments and collaboration.
- [x] **W2-T09 (P1)** Record the [data inventory](../docs/security/data-handling.md), local AI boundary, consent checks and recording rules for external discovery. See W2-T10 for policy approval.
- [~] **W2-T10 (P0)** Review the [threat model](../docs/security/threat-model.md) with the accountable owner and record independent sign-off, including workspace-wide patient access and role decisions.
- [x] **W2-T11 (P2)** Audit patient-related actions using route names and identifiers. Tests verify that bound records and request text stay out of metadata.

Verify the feature tests for policies, PHI logging, service access, headers and private channels. Check the [operator record](../docs/deployment/ga-operator-checklist.md) separately for W2-T02, W2-T03 and W2-T10.

## W3 — Monitoring and operations

- [x] **W3-T01 (P1)** Keep the public readiness probe minimal. Dependency detail is available to administrators.
- [x] **W3-T02 (P1)** Apply service probes and dependency ordering to the supported beta Compose file.
- [x] **W3-T03 (P1)** Show worker, scheduler, Reverb, imaging, AI, discovery and sync state. Distinguish missing data from a successful current run.
- [x] **W3-T04 (P1)** Correlate web and AI requests with request identifiers and limit diagnostic fields. Verify the identifier on responses.
- [x] **W3-T05 (P2)** Export private request, queue, job, sync and AI measurements. Check metric families and bounded labels in the running stack.
- [~] **W3-T06 (P2)** Validate alert thresholds and routing locally. Connect and acknowledge a real page with the on-call owner before enabling production.
- [x] **W3-T07 (P1)** Configure worker retries, timeouts, restart and scheduler heartbeats, including the long-running reference-data job. Document failed-job handling.
- [x] **W3-T08 (P1)** Document backups and demonstrate an isolated database and storage [restore](../docs/deployment/restore-drill.md). The target site must rehearse its own backup.
- [x] **W3-T09 (P1)** Document [rollback](../docs/deployment/rollback.md), including data-preserving upgrades and conditions that preclude schema reversal.
- [x] **W3-T10 (P2)** Mark the legacy production manifest and document the [supported topologies](../docs/deployment/README.md).

Verify `scripts/check-monitoring.sh`, `scripts/beta.sh metrics`, `backup` and `restore-test` using the [operator guide](../docs/deployment/beta.md). No real alerts are sent by the drill.

## W4 — Imaging

- [x] **W4-T01 (P2)** Extract study, measurement, ingestion, formatting and analytics services from the imaging controller. Keep existing client contracts.
- [x] **W4-T02 (P1)** Use aggregate counts for measurements and segmentations.
- [x] **W4-T03 (P1)** Assert a bounded query count as pages grow in `ImagingQueryBudgetTest`.
- [x] **W4-T04 (P1)** Preserve the [blank-identifier quarantine policy](../docs/imaging-ingestion-policy.md). Do not infer patient links.
- [x] **W4-T05 (P2)** Retain both historical imaging plans in version control. The active policy takes precedence.
- [x] **W4-T06 (P1)** Restrict iframe origin and message source, protect read-only study access and reject absent, invalid and unsupported measurements. Verify synthetic pixels and scrolling in a separate viewer stack.

Verify the [viewer drill](../docs/testing/ohif-viewer.md) and `e2e/tests/imaging.spec.ts`. No scanner or shared archive is connected in the beta.

## W5 — Imaging AI and measurements

- [x] **W5-T01 (P1)** Return mock, computed, provenance and disclaimer fields. Simulated results cannot be saved as a real computation.
- [x] **W5-T02 (P2)** Show clinician, AI, computed or unspecified origin. Never infer provenance from a missing field.
- [-] **W5-T03 (OUT-OF-GA)** Integrate an independently selected and validated segmentation model. No such model is bundled.
- [-] **W5-T04 (OUT-OF-GA)** Establish queue limits, persistence, retry and audit handling for the selected model and scanner workload.
- [-] **W5-T05 (OUT-OF-GA)** Validate the real model and supported image formats on an approved corpus.

Verify `ai/tests/test_imaging_provenance.py`, the imaging API tests and the measurement UI tests. Generated CT slices establish viewer behavior only.

## W6 — Interoperability

- [x] **W6-T01 (P2)** Validate emitted resources and the local CodeSystem against R4 using the pinned HL7 CLI. [Known terminology limits](../docs/interop/clinical-adapters.md) remain.
- [x] **W6-T02 (P2)** Test profile, Abby and decision-draft input shapes across the three adapters. Current cohort summaries query local clinical tables directly. Add an adapter-specific cohort test if that boundary changes.
- [x] **W6-T03 (P2)** Configure manual, FHIR and OMOP read projections. Reject unknown configuration. Uploads preserve assembly, patient identity and skipped-row summaries.
- [x] **W6-T04 (P3)** Plan [IPS export](../docs/interop/ips-export.md). Authoring, missing-data and profile decisions precede an implementation.

Verify `backend/tests/Feature/Interop`, `backend/tests/fhir/validate.sh` and the upload browser workflow. The HL7 CLI runs offline for code membership.

## W7 — AI and evidence review

- [x] **W7-T01 (P1)** Return evidence grades and research-use disclaimers. Render unavailable and advisory states explicitly.
- [x] **W7-T02 (P1)** Store per-user conversations and bound the context window across restarts. See [review and retention](../docs/ai/decision-quality.md).
- [x] **W7-T03 (P1)** Exercise unavailable local inference across the supported endpoints. Preserve a visible degraded state when a model cannot answer.
- [x] **W7-T04 (P2)** Require explicit versioned model identifiers, disable implicit local inference and persist the selected model with a reviewed decision. Verify a connected site’s actual installed model separately.
- [x] **W7-T05 (P2)** Stage review snapshots, require evidence review and record edits, review time, source choices and confidence differences.
- [-] **W7-T06 (OUT-OF-GA)** Ambient audio, diarization, transcript proposals, review and deletion controls remain a separate project. No meeting audio is collected.

Verify `DecisionReviewTest`, `AiServiceBoundaryTest`, the AI suite, the draft component suite and `scripts/beta.sh contracts`. These establish behavior with synthetic data and fake providers.

## W8 — Federated discovery

- [x] **W8-T01 (P2)** Answer authorized similarity requests using local fingerprint snapshots, a matching encoder version and signed aggregate responses.
- [x] **W8-T02 (P2)** Document and enforce peer configuration, allowed operations, audit records, source approval and separate service tokens.
- [x] **W8-T03 (P2)** Exercise two independent migrated databases, exporters, relays and AI services. Verify suppression, local results and disabled mode.
- [x] **W8-T04 (P2)** Support declared Beacon filters, opt-in, distinct-patient thresholds and rounded counts. Reject unsupported filters.
- [~] **W8-T05 (P2)** Document consent, peer direction and disclosure handling. Real MME peers and agreements require a site decision. All exchange remains off in the beta.

Verify `python3 federation/integration/smoke.py` and `python3 federation/integration/smoke_ai.py` per the [two-site guide](../docs/federation/compose-smoke.md). External trust, real TLS and representative multi-host load remain untested.

## W9 — Rare disease

- [x] **W9-T01 (P2)** [Defer computed VRS identifiers](../docs/interop/rare-disease.md). Preserve existing CAIDs where available. Make no network lookup in the beta.
- [~] **W9-T02 (P2)** Schedule GDV outside synthetic mode and test refresh failure, idempotency and recovery. Confirm a supervised site run before claiming operational freshness.
- [x] **W9-T03 (P3)** Record why ClinVar TSV evaluation dates are deferred. Treat sync date and last evaluation as separate concepts.
- [x] **W9-T04 (P3)** Exercise the [isolated Phen2Gene process](../docs/interop/phen2gene.md) with generated examples. Supplying a reviewed reference and validating its output are separate prerequisites for real-world use.
- [x] **W9-T05 (P2)** Document [channel-specific opt-in and withdrawal](../docs/interop/discovery-consent.md) and the [disclosure record](../docs/interop/disclosure-log.md).

Verify the Discovery, Beacon, MME, ClinGen and ClinVar suites. Use generated reference fixtures. A [full GRCh38 refresh](../docs/interop/clinvar.md) requires a supervised first run outside this beta.

## W10 — Cardiac Heart Team demo

- [x] **W10-T01 (P3)** Provide the board, agenda, completeness checklist and nine stages. Stage changes validate the expected current state.
- [x] **W10-T02 (P3)** Record optional team-entered candidacy, optimization, procedural and follow-up plans with a decision. Reject cross-board fields.
- [x] **W10-T03 (P3)** Capture typed inputs for perioperative review, frailty, pulmonary status and optimization. The pack computes no score or treatment recommendation.
- [x] **W10-T04 (P3)** Link imaging references, checklist tasks, agenda sessions, decisions and follow-up to a synthetic case.
- [x] **W10-T05 (P3)** Exercise a complete case workflow, access checks and repeatable installation. Provide the [demo walkthrough](../docs/interop/cardiac-demo.md).

Verify `CardiacHeartTeamPackTest`, `CaseWorkflowTest` and `BoardDecisionTest`. Enable the optional fixture with `scripts/beta.sh cardiac-demo` on an independent synthetic workspace.

## W11 — Performance and data lifecycle

- [x] **W11-T01 (P1)** Bound queries on case lists, patient search, profile, odyssey worklist, imaging, Commons and genomics.
- [x] **W11-T02 (P1)** Add indexes for channel cursors, upload lists, exact gene comparisons, visit notes, wiki and reference lookup. See the [measurement record](../docs/testing/performance.md).
- [x] **W11-T02b (P2)** Use dedicated Redis in the beta. Set retry-after above long job timeouts.
- [x] **W11-T03 (P2)** Page lists, thread replies and [patient events](../docs/testing/patient-profile.md). Show partial-history notices and export a full CSV. Test 327 rows in a browser and 50,000 measurements on PostgreSQL.
- [x] **W11-T04 (P2)** Split web vendors, charts and export code. Gate development tooling. Verify normal and synthetic bundles.
- [x] **W11-T05 (P2)** Measure a five-client realtime and study-list workload. These local baselines do not predict production capacity.
- [~] **W11-T06 (P2)** Document [retention](../docs/deployment/data-retention.md). Destructive pruning remains subject to a site retention and hold policy.

Verify `backend/tests/Feature/Performance`, imaging query budgets, the web builds and `scripts/beta.sh baseline`. Keep the workload and measurements together.

## W12 — Accessibility, language and error states

- [x] **W12-T01 (P2)** Add keyboard, focus, semantics, contrast, mobile layout and automated axe checks to the core paths. Manual assistive technology testing remains a release check.
- [x] **W12-T02 (P2)** Use visible loading, empty, error and bounded retry states in the tested workflows. Check failures as well as happy paths.
- [x] **W12-T03 (P3)** Document the English beta and the [localization decision](../docs/ux/beta.md).
- [x] **W12-T04 (P2)** Test the mandatory password dialog, account forms, keyboard navigation, focus return and user-facing error handling.

Verify the web accessibility component tests and [Chromium audit](../e2e/tests/accessibility.spec.ts). Automated checks cannot establish WCAG conformance.

## W13 — Documentation and release

- [x] **W13-T01 (P1)** Reconcile the project overview, state, roadmap, risk register and both completion checklists.
- [x] **W13-T02 (P1)** Document a [fresh isolated install](../docs/deployment/beta.md), environment matrix and the separate connected deployment path.
- [x] **W13-T03 (P1)** Retain research-use labeling and add a synthetic-only notice across login and the signed-in workspace.
- [x] **W13-T04 (P1)** Publish the [OpenAPI document in the repository](../backend/public/docs/openapi.yaml) and enforce route and schema parity. External publication is separate.
- [~] **W13-T05 (P2)** Provide license notice, contributing guide, disclosure process and changelog. The existing proprietary notice conflicts with the proposed Apache 2.0 change. Only the rights holder can authorize relicensing.
- [~] **W13-T06 (P1)** Document [release and upgrade steps](../docs/deployment/release-process.md) and changes. Tagging and publication await approval and a green hosted revision.
- [x] **W13-T07 (P2)** Document stores, data movement, disclosure boundaries and limitations for review.

Verify the link and milestone checks, `php tests/openapi/generate.php --check` and `vendor/bin/pest tests/openapi` from an isolated backend with developer packages.

## W14 — Maintainability

- [x] **W14-T01 (P3)** Extract imaging services and cover the controller and query counts. See W4-T01.
- [x] **W14-T02 (P3)** Extract timeline processing and rendering from PatientTimeline.
- [x] **W14-T03 (P3)** Split Commons requests by resource. Exercise the client contracts.
- [x] **W14-T04 (P3)** Retain and extend the CaseDetailPage split with the board panel and case tab tests.
- [x] **W14-T05 (P3)** Separate imaging analytics, criteria, studies, features and statistics.
- [x] **W14-T06 (P3)** Extract Abby history, message log and helpers. Test chat, history and dismissal.
- [x] **W14-T07 (P3)** Extract ClinVar and upload table components. Test keyboard operation, review and parsing feedback.

Verify frontend typecheck, lint, unit coverage and both production builds plus the backend suite. See [current order of work](ROADMAP.md) for the remaining promotion sequence.
