# Aurora internal beta

**Open for assigned internal testers since 29 December 2026.** [Sign in](https://aurora.acumenus.net/login) and use the [standalone worksheet](testing/Aurora-Beta.html) or the [text walkthrough](testing/beta.md). Use fictional data only, including names, addresses, comments, uploads and screenshots. The site has a public sign-in page. Operators assign accounts privately. Registration, email and SMS delivery are off.

## First session

Coordinators can use the [setup and invitation guide](testing/team-invite.md) to organize pairs and collect results.

1. Get a test account from the coordinator. Set a new password when prompted and confirm the synthetic notice is visible.
2. Find a generated patient. Review the timeline, then create a case and invite a teammate. The initial workspace has 33 generated patients. The [Heart Team example](interop/cardiac-demo.md) is available to its case team. An administrator can assign additional testers to the case.
3. Open Commons in two separate browser profiles. Verify presence, messaging and notifications. Complete a review session, a vote and a follow-up.
4. Test [phenotype lookup](interop/hpo.md), history export, a synthetic upload and the unavailable states listed below. Report problems with the time, browser, role and request ID where available. Never include account secrets or raw browser state. Follow the [private reporting procedure](../SECURITY.md) for an access or data incident.

## Decision record

| Condition | Result on 2026-12-29 |
|---|---|
| Owner approval | Internal assigned accounts, generated cases only, isolated deployment at `aurora.acumenus.net` with HTTPS |
| Deployment | [Frozen source and operator record](deployment/hosted-beta.md). Dedicated volumes, database, queue, application services and generated settings. |
| Transport and entry | HTTP redirected to HTTPS. Both initial users signed in, opened the dashboard and a patient profile, subscribed to private and presence channels, exchanged live typing signals and signed out. |
| Release rehearsal | 56 Chromium checks passed with no retries, including 28 views at two widths, mandatory password change, case handoff, live file delivery, retry, voting, upload, history paging and CSV download. See [verification](testing/verification.md). |
| Service health | Eight running containers healthy, initializer exited successfully. Private checks verified 14 API and two AI metric families, including service heartbeats. |
| Restore | The hosted snapshot restored into a separate, temporary database. Both archive checksums, file trees and database counts passed. See [restore drill](deployment/restore-drill.md). |
| Follow-up | The coordinator assigns individual accounts and records tester feedback. Review [remaining items](../.planning/GA-READINESS-PLAN.md) before considering a connected release. |

## Intentionally disconnected

| Function | What a tester should see |
|---|---|
| Imaging | Study metadata and measurement workflows are available. The archive viewer says it is disconnected. No host imaging archive or real scanner files are present. |
| Reference data and exchange | Local upload and analysis, example phenotype search and export can run. Remote evidence refresh, MME, Beacon and federation stay off. |
| Models | Local structured-record calculations are available. External generation, evidence retrieval, model-based drafting and real image segmentation are unavailable. Unavailable model responses remain labelled. |
| User management | The operator provides the initial password privately. No email is sent. Provider settings are read-only. |

The release is for workflow testing and research demonstrations. Automated test results do not establish clinical performance, formal accessibility conformance or authorization to process real records. See the [limitations and controls](security/threat-model.md), [application checklist](../.planning/comprehensive-app-completion-todo.md) and [connected-release checklist](deployment/ga-operator-checklist.md).
