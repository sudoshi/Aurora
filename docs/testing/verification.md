# Beta verification record

**2026-12-29** · [Hosted release](../deployment/hosted-beta.md) · [Reproduction](../../CONTRIBUTING.md) · [Remaining decisions](../../.planning/GA-READINESS-PLAN.md)

The application source came from the integrated checkout based on `c0558e0`. The [packager](../../scripts/package-beta.py) copies reviewed build and test inputs and records a deterministic source fingerprint. Verification used disposable projects, generated data and separate credentials. The web build at the hosted origin uses that origin's public Reverb settings. Its source is the same as the loopback rehearsal. No new GitHub Actions result, public release or GA certification is implied.

The evidence below describes that release. The subsequent [desktop interface review](desktop-interface.md) covers the local redesign separately.

## Automated evidence

| Area | Result | Scope |
|---|---|---|
| Laravel | 1,109 passed with 8,496 assertions, one opt-in size report skipped in the default run, 78.9% coverage | PHP 8.4, PCOV and new PostgreSQL 17. The separate size-report run passed with 62 profile, section and event tests on host PHP 8.5. |
| API specification | 12 tests passed, 2,531 assertions | Offline generation, operation and middleware parity and response schema checks. [Coverage limits](../api/openapi.md) apply. |
| Web | 217 tests in 59 files. Statements 76.18%, branches 69.33%, functions 67.47%, lines 78.34%. | Node 22.24.0, npm 10.9.9, clean install, TypeScript, ESLint and both production builds. |
| AI service | 523 tests, 79.26% whole-package coverage | Python 3.12 image and Python 3.13 checks, Ruff, mypy, package consistency. No live provider calls. |
| Application contracts | 256 browser call sites, eight distinct FastAPI operations and seven integration tests | Compared UI calls to Laravel routes and the AI service. Ran integration tests on a migrated synthetic database. |
| Browser | 56 checks passed in 2.8 minutes, retries disabled | Fresh synthetic database with the Heart Team pack. Assigned-account creation, password change, session and case lifecycle, voting and follow-up, teammate lookup by display name, two-client attachment delivery, retry without duplicate posting, history export, upload, phenotype and unavailable-state checks. |
| Accessibility | 28 route and query states × two widths | Chromium at 1440 and 390 CSS pixels, axe WCAG 2.1 A/AA rules, overflow and browser/API errors. See [manual checks](../ux/beta.md). |
| Offline handout | Chromium at 1440 and 390 CSS pixels | Twelve checks, completion counts, byte-for-byte fictional upload, results export, print controls and axe checks with the network disabled. Print preview fits two A4 pages. |
| Concurrency | Five-browser scenario passed | [Durations and query counts](performance.md). |
| Federation | 65 relay tests plus two isolated scenarios with 36 and 60 checks | Independent databases, exporters, signed aggregates and local-versus-remote handling. [Limits](../federation/compose-smoke.md) include peer TLS and multi-host behavior. |
| Imaging viewer | 31 checks passed | Separate [OHIF lab](ohif-viewer.md) with generated CT images and a disposable archive. Verified rendered pixels, scrolling, one length and disconnected behavior. No site integration. |
| Interoperability | 44 R4 files, zero validation errors | HL7 CLI 6.9.10. Terminology membership was not validated. See [offline warnings](../interop/clinical-adapters.md). |
| Phenotype tooling | Five isolated program tests | Pinned [Phen2Gene fixture](../interop/phen2gene.md) using invented reference material. No patient or medical accuracy evaluation. |
| Quality checks | Pint, Larastan level 1, actionlint, Composer, both npm audits, locked Python dependency audits, current-source Gitleaks | Results cover these inputs and tooling at the time of the run. Historical credentials require separate action. |
| Operations | Service probes, metrics, rule checks, backup and restore passed | 14 API and two AI metric families. Seven alert rules and routing tested locally. No real notifications were sent. |

## Additional participant rehearsal

After the main browser run and its backup, a separate local rehearsal used two freshly assigned `attending` accounts. Neither participant had administration privileges. Both changed their initial password. One selected a fictional patient, created a case and found the other participant by display name. The second opened the case, voted and completed a follow-up. The first saw the update on reload and managed the session agenda, start and end. The pair exchanged a text attachment in General and the downloaded bytes matched. Both signed out and browser Back returned to sign-in. This exercise is separate from the 56-test count. The [coordinator guide](team-invite.md) describes how to repeat it.

## Actual hosted path

At both launch and the 17:53 UTC update, HTTP redirected to HTTPS with valid certificate verification. The real sign-in response matched the deployed web container. After the update all ten linked initial JavaScript and stylesheet assets also matched byte for byte. Two Chromium contexts each reached the synthetic dashboard and patient timeline, joined private and presence channels, saw one another, exchanged an ephemeral typing signal over WSS and completed sign-out. The check submitted no chat message. The fixture-only suite also exercised durable messages, replies and notifications separately.

The [restore record](../deployment/restore-drill.md) distinguishes the rehearsal data from the first hosted backup. Initial hosted counts were two users, 33 generated patients and 76 migrations. The [protected site](../deployment/hosted-beta.md) is for internal workflow testing.

## Interpretation

Earlier failures included a redirect assertion, role assignments surviving test resets, missing routes, inconsistent payloads, inaccessible mobile scroll regions and a missing test fixture for the WebSocket origin. The release rehearsal ran again from new fixtures after fixes. In a follow-up rehearsal, 27 checks failed and one dependent step did not run during a host-wide disk stall. Both administration checks timed out waiting for network activity to settle. The [performance notes](performance.md) describe the evidence. The same frozen input passed all 56 checks on a new database after I/O recovered, with the original timeouts and retry settings.

Release readiness for real data additionally requires the [operator decisions](../deployment/ga-operator-checklist.md), independent access review, real integration validation and a passing hosted CI run for the intended revision. Tests here do not establish clinical performance or readiness to connect to patient systems.
