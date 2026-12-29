# Aurora trust boundaries and review status

Updated 2026-12-29. This engineering record covers the synthetic research build. Institutional acceptance, external connectivity and use with identifiable records require separate review.

## Decisions retained from 2026-06-20

**D1, open clinical workspace.** Signed-in clinical users share access to the patient roster, imaging, genomic records and diagnostic worklists. Cases are restricted to the case creator, team and administrators. Session management is reserved for the creator or an administrator. Joining a session does not grant the right to open its cases. This policy has different consequences from a department- or encounter-based system. A site requiring patient-level compartmentalization must resolve that gap before use.

**D2, internal identification and restricted external sharing.** Internal profiles and exports can remain identified. External discovery has separate policy gates. Removing names does not eliminate the possibility of identification from a rare phenotype, a vector or an unusual combination of details. A download, a discovery grant and approval to send an AI prompt are independent decisions.

## Controls and residual work

| Boundary | Control exercised in the beta | Remaining decision or check |
|---|---|---|
| Browser to Laravel | Assigned accounts, Sanctum, role checks, same-origin proxy, input limits, scoped queries and logout cleanup | Protect test workstations. Confirm real origin, TLS termination, access policy and account lifecycle before a shared deployment. |
| Cases and meetings | Team policy on subresources and agenda selection, restricted mutations and redaction of inaccessible case details | Confirm whether shared session titles and times meet the site's policy. |
| Commons | Private channel visibility, authenticated attachments, scoped replies and channel authorization | Reconcile historical files on any older public disk before exposure. Define attachment retention. |
| Clinical access audit | Authenticated successful accesses on covered routes store feature, action, route keys and request context. Model parameters are reduced to identifiers. | General audit writes are best effort. Alert on audit-write failure and determine whether the intended environment requires blocking access on write failure. |
| Laravel to AI | A dedicated per-site bearer identity, no redirect following, separate metric credential and correlated request IDs | Keep transport private. Approve any provider, destination, prompt transformation, model and validation before enabling external calls. |
| Imaging | Synthetic beta blocks the viewer. The optional proxy uses a short-lived HttpOnly grant, study registry, read-only DICOMweb, scoped content policy and required audit write. | The shared credential was previously exposed. Rotate through the owner before reconnecting. Verify scanner formats and browser behavior independently. |
| Discovery | MME and Beacon disabled in the beta. Per-channel active grants, direction rules, minimum group size and withdrawals are exercised in fixtures. | External participation, legal terms, response to withdrawal and identity of the recording operator require approval. |
| Federation | Separate credentials, signed aggregate exchanges, source approvals and model checks in private fixtures | Verify peer identity and TLS at the perimeter. Assess inference risk before transferring a vector. No real peer is configured. |
| Operations | Debug off in beta, separate project storage, private metrics, file and DB restore drill | Confirm host configuration, off-site recovery, alert delivery and named responders for an actual deployment. |

## Release evidence

Use [verification](../testing/verification.md), the [data inventory](data-handling.md), [monitoring runbook](../deployment/beta-monitoring.md) and [operator checklist](../deployment/ga-operator-checklist.md). Automated checks establish the specific behavior they exercise. A clean current-tree scan leaves historical commits unchanged.

**Sign-off pending.** The owner should record the approved environment, permitted data, review date, reviewer, remaining exceptions and expiry of any exception. No external sign-off is claimed here.
