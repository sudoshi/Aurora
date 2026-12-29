# Internal beta feedback

Use a private channel agreed with the coordinator. Send one item for each reproducible issue. Keep the worksheet free of credentials, names, account identifiers, raw payloads and clinical details.

| Field | Record |
|---|---|
| Run | Date, time with zone, release fingerprint prefix, browser, operating system and viewport |
| Scope | Role, [walkthrough](beta.md) step and a fictional example label |
| Steps | Smallest sequence that reproduces the issue |
| Expected | The change or response you expected to see |
| Observed | Actual result and whether it persists after reloading |
| Impact | Blocks the whole session, blocks one task, has a workaround or affects presentation |
| Diagnostics | Request ID if shown. Include only reviewed, cropped images of generated content. |
| Follow-up | Coordinator's issue reference, owner, fix revision and result of retesting with the original role |

## Stop conditions

For a suspected data or access concern, stop that exercise immediately. Use [private reporting](../../SECURITY.md). Keep the incident out of ordinary feedback lists.

## Coordinator review

Confirm each participant has a separate assigned account. Exercise creation, handoff, acknowledgement and closure with two people. Collect both keyboard and pointer feedback and at least one small-screen pass. Track each blocked path to a successful retest or a documented scope decision. Disconnected integrations that accurately explain their state are expected in this beta. A missing explanation, false success or lost work is a defect.
