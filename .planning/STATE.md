---
gsd_state_version: 1.0
milestone: synthetic-beta
milestone_name: Aurora assigned-account beta
status: internal_testing
last_updated: "2026-12-29"
last_activity: "Released case handoff and live attachments. Verified HTTPS, WSS and restores before and after promotion."
---

# Current position

**Internal testing is open** at [aurora.acumenus.net](https://aurora.acumenus.net/login). The owner approved an isolated deployment for assigned testers using fictional records only. See the [operator handoff](../docs/deployment/hosted-beta.md) for the release fingerprint and account procedure. No shared credential, external peer or live patient database was used.

| Question | Record |
|---|---|
| How do I run a fresh workspace? | [Install and operate the beta](../docs/deployment/beta.md) |
| What should a tester try? | [Worksheet](../docs/testing/Aurora-Beta.html), [tester guide](../docs/testing/beta.md) and [Heart Team demo](../docs/interop/cardiac-demo.md) |
| What passed and under which conditions? | [Verification record](../docs/testing/verification.md) |
| Which capabilities are complete? | [185-row application checklist](comprehensive-app-completion-todo.md) |
| What still gates a connected release? | [101-task GA register](GA-READINESS-PLAN.md) and [operator checklist](../docs/deployment/ga-operator-checklist.md) |
| Which risks need decisions? | [Open concerns](codebase/CONCERNS.md) |

## Handoff

1. Keep the source revision and generated environment separate. Run the gates from a clean copy, including a fresh database and an upgrade rehearsal.
2. Review the demo boundaries with the beta coordinator and record browser and accessibility feedback. Each participant uses a distinct assigned account.
3. For subsequent promotions, record the exact revision, audience, access control, approval and rollback target. Keep patient systems disconnected.
4. Resolve connected-release controls separately. The historical `v2.0.0-ga` tag predates these changes. Its name is not a readiness assessment.

The June snapshot remains at `c0558e0`. The previous 47% figure described an older phase structure. Current progress is measured by the individual tests and gates, without assigning deployment credit for code changes.
