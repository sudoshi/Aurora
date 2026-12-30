# Desktop interface verification

The December 30, 2026 review covers the local Aurora checkout based on `f40d5f6`, with the [desktop design system](../ux/desktop-design.md) applied. It uses isolated synthetic records. The [18-page visual review](../ux/desktop-review.pdf) contains 24 captures of Medgnosis, the previous Aurora interface and the completed desktop views. The [earlier beta release](verification.md) has its own verification history.

## Results

| Check | Observed result |
|---|---|
| Design source | The eight shared background values and five raised or inset shadow definitions match Medgnosis `8009943` in each theme. Foreground and signal colors were checked separately. |
| Build | Clean install, frontend and browser TypeScript checks, ESLint with zero warnings, standard Vite build and isolated beta build passed. Node 22.24.0 and npm 10.9.9. The clean build reproduced the application files byte for byte. |
| Unit and component tests | All 679 tests passed across 123 files. V8 measured 79.80% of statements, 70.49% of branches, 72.51% of functions and 82.17% of lines within the [configured coverage scope](../../frontend/vite.config.ts). |
| Viewer | All 31 checks passed in the standard-build OHIF and Orthanc lab. These included synthetic CT slices, a measurement round trip, the disconnected state, archive unavailability and the content policy. |
| Contrast | [Palette tests](../../frontend/src/components/ui/__tests__/themeContrast.test.ts) check 148 foreground/background combinations. The lowest measured text ratio across six solid surfaces was 4.97 to 1. Control edges measured at least 3.20 to 1 and focus rings at least 5.66 to 1. These measurements exclude disabled states, images and blended backgrounds. |
| Other browser engines | Firefox 162.0 at 1536 × 960 in Night and WebKit 27.2 at 1440 × 900 in Day passed 13 paths each. No observed page errors, automated contrast or other axe violations, frame overflow or clipped active tabs. WebKit was the Playwright engine on Linux. |
| Desktop display and motion | All 24 visits across three display configurations passed with normal motion enabled. The command bar, reading area and status bar fit independently. Both notices were visible and Inter and Fira Code loaded locally. |
| Desktop overlays | All 42 checks of 21 dialogs and drawers passed. Focus entered and returned, the contents fit horizontally, long bodies allowed keyboard scrolling and axe reported no A/AA violations. Opening and cancelling produced no application writes. |
| Inline decisions | All four case and session proposal checks passed across both themes. Keyboard focus entered at the case selector or recommendation field, the selected case was locked while drafting in a session, and cancellation restored focus without a write. |
| Patient context | All 12 views of patient selection, link confirmation, outcome assessment and Phenopacket import passed frame and axe checks with no unhandled errors or writes. The checks used 1280 × 800 Night, 960 × 540 Day and 640 × 400 Night. |
| File controls | A long filename and wrapped case title fit in six zoom and theme combinations. Upload remained 36 px high and the destination stayed in view. In forced colors the file selection button retained its outline. |
| Visual review | Inspected all 18 rendered pages. The PDF is tagged and contains selectable review text, embedded fonts and 24 high-resolution screenshots. All pages include synthetic and research-use notices. `qpdf --check` found no syntax or stream encoding errors. |
| Density | 90 timeline layouts across six effective widths, zoom ranges, panning and available dock states passed checks for distinct event targets and axis labels. At 640 × 400 effective CSS pixels the study link review kept the selected destination, consequence and full action row in view. |
| Supporting checks | The API check matched 285 frontend calls including 10 distinct FastAPI paths. Route checks and all seven local service integration tests passed. The offline worksheet, beta contract checks, milestone consistency, tester kit and Git whitespace checks passed. |

Vite reports a 568 kB handbook content chunk, about 180 kB compressed. The standard build manifest places this content outside the initial import graph. The Handbook and Capabilities views share the content.

## Coverage

The [desktop matrix](../../e2e/tests/accessibility.spec.ts) loads 80 routes and deep links in Night and Day at 1280 × 800 and 1440 × 960. This gives 320 page checks, grouped into 44 browser tests. A separate upload workflow checks the detail route after the server assigns its ID.

| Area | Views | What to inspect |
|---|---:|---|
| Access | 3 | Login, assigned-account registration notice, callback error |
| Daily work | 8 | Today, cases, case overview, discussion, decisions, documents, annotations, team |
| Review | 7 | Calendar, session list and room, decision queue, votes, follow-ups and direct decision link |
| Records | 11 | Roster and patient summary, list, timeline, labs, visits, notes, genomics, imaging, diagnosis and similar patients |
| Imaging | 10 | Studies, patient history, features, criteria, analytics, study detail, measurements, features, segmentations and metadata |
| Genomics | 8 | Variants, drug reference, criteria, uploads, ClinVar, analysis, molecular board and alerts |
| Discovery and support | 10 | Rare disease, diagnostic odyssey, similarity, Copilot with and without a patient, guidelines, drugs, genomics, prognosis and rare disease advice |
| Commons | 7 | Entry, general discussion, case review, Ask Abby, announcements, wiki and activity |
| Reference | 4 | Capabilities, handbook, response assessment and missing route |
| Settings | 5 | Profile, notifications, appearance, account and Abby |
| Administration | 7 | Overview, users, audit, roles, authentication, AI providers and health |

Each visit checks its URL, theme, heading, synthetic environment and intended-use notices, loading placeholders, unhandled page exceptions and failed API responses. The [shared checks](../../e2e/tests/interfaceChecks.ts) measure frame overflow, clipped active tabs and words broken within key table labels. Axe scans use the WCAG A and AA tags through 2.2. A local scrollbar can be appropriate for a large table or chart.

### Interaction and error checks

- [Desktop tasks](../../e2e/tests/clinical-interface.spec.ts) cover skip navigation, rail and theme persistence, keyboard search, nested dialogs, focus return, large workload counts, dense timeline targets, open treatment dates, multiple-study linking and cancellation, personal votes versus board outcomes, channel details, docked assistance, reduced motion and forced colors.
- [Patient context](../../e2e/tests/patient-context.spec.ts) exercises unresolved searches, a reviewed change to a newly created test case, verification after reload, and cancellation of an assessment, a Phenopacket import, a document upload and a team invitation at 960 × 540 effective desktop pixels.
- [Viewer tests](../../frontend/src/features/imaging/components/__tests__/OhifViewer.test.tsx) cover the first frame event, a conflicting study UID, switching study and patient, retry after partial failure and the timing of edits during a save. Some tools omit the event's study UID. The active frame and origin are checked in either case.
- [Clinical workflows](../../e2e/tests/clinical-workflows.spec.ts) exercise search to record, the three aggregate displays and patient-specific molecular evidence. [Long history](../../e2e/tests/long-history.spec.ts) exercises the larger seeded chart.
- [Synthetic beta](../../e2e/tests/synthetic-beta.spec.ts), [patient profile](../../e2e/tests/patient-profile.spec.ts), [case](../../e2e/tests/case-lifecycle.spec.ts), [session](../../e2e/tests/session-lifecycle.spec.ts), [Heart Team](../../e2e/tests/heart-team.spec.ts), [live collaboration](../../e2e/tests/realtime.spec.ts) and [handoff](../../e2e/tests/team-handoff.spec.ts) check connected local workflows.
- Component fixtures also exercise missing identifiers, records that change during review, a missing study in a batch and unexpected patient IDs. Targeted browser tests inject large counts and overlapping treatment entries into local responses. Those stress cases leave the underlying records unchanged.

### Additional browser review

The supplementary checks used the same compiled beta and synthetic fixtures. To repeat them, run the following tasks in a dedicated test session.

1. For the engine comparison, visit Today, the first patient summary and timeline, the first case, the direct decision link, the first session, the first imaging study, patient imaging history, Genomics, Reanalysis alerts, Commons general, Appearance and user audit. Use the same checks as the desktop matrix.
2. At 1280 × 800 Day and 960 × 540 Night, open and escape each of the following without submitting. Check About Abby, Add patient, New Case, Edit case, Upload document, Add member, Add entry, Schedule session, Invite, Edit session, Upload variants, Add measurement, single and multiple study linking, New Odyssey, Import Phenopacket, Encode patients, New user, user details, New role and service details. Check the inline Propose decision form separately on the case and session pages.
3. Repeat the timeline checks at widths of 853, 960, 1024, 1280, 1440 and 1920 CSS pixels. Open and close the assistant where docking is available. Move through the one-, three- and ten-year ranges and all history. Pan to earlier periods while available. Measure settled target rectangles within each track and gaps between tick labels.
4. Review a two-study link at 1280 × 800, 960 × 540, 853 × 533 and 640 × 400 effective workspace sizes. Change the destination with the keyboard. Check that the button description includes its identifiers and consequence, then cancel. Reduced CSS dimensions approximate zoomed window space and do not reproduce every operating system magnification mode.
5. With motion enabled, check Today, the roster, the first patient, the first case, Genomics, the first study, Commons case review and Appearance. Use 1920 × 1080 in Day, 2560 × 1440 in Night and 960 × 540 at double pixel density in Night. Wait for fonts to load. Check the notices, frame bounds, local font requests and page errors.
6. To check a long identifier or filename at high zoom, open Documents on the first case and select a fictional file. Use 1280 × 800, 960 × 540 and 640 × 400 effective pixels. Confirm the displayed filename, size and receiving case. Check that the controls retain their usual height even when the case title wraps. Cancel without uploading. Repeat in the other theme.

## Repeating the checks

Use Node 22, the pinned frontend and browser dependencies, Playwright Chromium, Python 3 and Docker Compose. Run from the repository root after installing dependencies in `frontend` and `e2e`. Use a new project, private state directory and unused loopback port for each full run. The suite writes to its own synthetic fixture. Keep its browser state, traces and generated accounts private.

```sh
npm --prefix frontend run typecheck
npm --prefix frontend run lint -- --max-warnings 0
npm --prefix frontend test -- --coverage --maxWorkers=2
npm --prefix frontend run build
(cd e2e && ./node_modules/.bin/tsc --noEmit && node check-api.cjs && node check-worksheet.cjs)
scripts/check-beta-contracts.sh
python3 scripts/check-milestones.py
python3 scripts/build-tester-kit.py --check
git diff --check
```

```sh
umask 077
export AURORA_BETA_PROJECT="aurora-beta-desktop-$(date +%s)"
export AURORA_BETA_STATE="$(mktemp -d)"
export AURORA_BETA_PORT=18453
scripts/beta.sh init
scripts/beta.sh build
scripts/beta.sh up
scripts/beta.sh cardiac-demo
scripts/beta.sh check
AURORA_BETA_CARDIAC=1 scripts/beta.sh test
scripts/beta.sh contracts
scripts/beta.sh stop
```

For image viewing, run the [isolated OHIF lab](ohif-viewer.md) against the standard frontend build. Its test archive uses generated studies. The beta itself keeps clinical connections disabled.

## Scope of the evidence

These checks measure implementation behavior. They cannot establish clinical safety, full accessibility conformance or usability by representative clinicians. Use the [desktop review protocol](../ux/beta.md) for observed work, interruption and wrong-record scenarios, assistive technology and sign-off. A hosted release, clinical integration and validation with real patient information are separate decisions.
