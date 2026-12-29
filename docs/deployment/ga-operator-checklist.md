# Connected release decision record

Updated 2026-12-29. Use [the isolated guide](beta.md) for a local beta. This checklist covers work requiring a site, external operator or release owner. Leave each item open until the person responsible records evidence. Never paste credentials, patient information or unredacted logs into this record.

## Hosted synthetic pilot

The [hosted record](hosted-beta.md) and [verification evidence](../testing/verification.md) describe the approved site. A checked item applies to that site only.

- [x] The owner explicitly authorized hosting fictional cases for assigned internal testers at `aurora.acumenus.net`, including DNS and HTTPS.
- [x] Recorded a frozen source fingerprint, verified inputs and rehearsed the project on independent synthetic fixtures.
- [x] Verified dedicated database, cache and storage, debug off and assigned accounts. No host patient data or shared credentials were used.
- [x] Verified HTTP redirection, valid HTTPS, deployed assets and the WSS upgrade through the actual vhost. The web port binds to loopback on 8085.
- [x] Verified the synthetic notice, two distinct account logins, profile views, private subscription, presence, typing and logout. The required password-change flow passed in a separate fixture.
- [x] Checked runtime probes and heartbeats and performed an isolated [restore](restore-drill.md) of the hosted backup. External communication remains off.
- [ ] The coordinator assigns individual accounts privately, collects feedback, confirms the exercise end date and names the incident contact.
- [ ] Before any connected promotion, record a green hosted run for the intended revision, off-host recovery and rollback evidence, named monitoring recipients and an acknowledged test notification.

Stop testing if any real record, personal attachment, unexpected external transfer or incorrect account boundary appears. Follow the [private reporting procedure](../../SECURITY.md).

## Before connecting actual services or data

| GA ID | Accountable owner | Evidence to retain |
|---|---|---|
| W2-T02 | Shared archive operator | Rotate the historically exposed Orthanc credential under explicit approval. Coordinate all consumers, confirm retirement through the service owner and keep secrets in approved storage. |
| W2-T03 | Repository owner | Decide and coordinate history cleanup, forks, cached artifacts, collaborator resynchronization and a separate history check. A clean current tree does not close this item. |
| W2-T08 to T11 | Institutional reviewer | Approve access boundaries, case and role policy, audit coverage, operational logging and the [threat model](../security/threat-model.md). |
| W3 | Operations | Record health, queue recovery, alert delivery, off-host restore and rollback evidence in the actual environment. |
| W4 and W5 | Imaging owner | Review real format support and viewer session scope, validate origin, image rendering, measurement units and failure behavior before a PACS connection. |
| W6 and W9 | Data owner | Review assembly provenance, reference-data refresh and migration impact. Investigate conflicting legacy annotations without altering them automatically. |
| W7 | AI owner | Approve deployed model identity, data boundaries and provider behavior. External processing remains disabled until its own review. |
| W8 and W9 | Exchange lead | Review direction, TLS, snapshot source approvals, peer agreements, opt-in, withdrawal, disclosure reporting and retention. Do not infer consent across channels. |
| W13 | Release and rights owners | Resolve the requested license change, approve the exact tag, release notes, publication and compatible upgrade path. |

## Completion record

For each action record the ID, actor, UTC time, site, source revision, result, evidence location, outstanding risk and accountable reviewer. Prefer links into restricted operations records. Do not attach dumps, browser state, release secrets or patient exports.
