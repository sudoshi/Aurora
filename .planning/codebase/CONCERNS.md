# Open concerns and evidence

Reviewed 2026-12-29. This register records risks that remain after the internal beta launch. Use the [GA register](../GA-READINESS-PLAN.md) for status and [operator checklist](../../docs/deployment/ga-operator-checklist.md) for assignment.

| Scope | Current control | Remaining decision or check |
|---|---|---|
| Shared image archive | Base proxy and synthetic viewer are off. Synthetic CT was used in a separate viewer test. | W2-T02 and W2-T03 require shared-owner credential response and coordinated history handling. Check real formats, bulk metadata and TLS before enabling a site viewer. |
| Accounts and clinical data | Synthetic registration is closed. Case, team and channel data have scoped access. The workspace still allows broad patient-level reads. | W2-T10 requires a named reviewer to approve or narrow the patient and role policy before real data. |
| Production topology | The [synthetic site](../../docs/deployment/hosted-beta.md) has isolated containers, dedicated storage, HTTPS, WSS, worker and scheduler, with debug disabled. | Reconcile any existing host environment, restart policies, scheduler, HTTPS, websocket forwarding and service health before a deployment. |
| Reference quality | Full GRCh38 sync, release membership, assembly-aware matching and explicit skip counters. | Supervise the first full import. Review legacy unconfirmed assemblies, historical annotations and withdrawn records. Previously copied patient annotations are not automatically revoked. |
| Discovery | Separate opt-in, expiry, withdrawal, direction and disclosure events. The beta disables exchange. | Decide acceptable peer agreements, provenance, audit retention and recovery. A withdrawal cannot recall an earlier transmission. Vector exchange needs separate review. |
| AI | External drafting disabled. Staged reviews, source choices, confidence and degraded behavior have tests. | Validate model identity, evidence retrieval and data handling before external use. Simulated image features, clinical scores and live transcription are outside the beta. |
| Performance | Five-client timings and large synthetic histories are [measured](../../docs/testing/performance.md). A host write stall caused fixture timeouts. Readiness alone cannot establish write latency. | Benchmark long patient histories, large files, specific GPUs, site load and background jobs at deployment scale. |
| Operations | The first hosted backup restored to a separate database with both file trees. Alert rules were checked without sending notifications. | Assign storage, on-call, retention and rollback owners. Record a site restore, alert delivery and tested runbook. |
| Quality | Automated UI, axe and keyboard tests cover selected role and page states. | Check screen readers, further browsers, real devices, language needs and non-default error and loading states with participants. |

Local verification does not establish a production data inventory, medical efficacy, regulatory status or approval to connect external systems. For historical issue details use the June version at `c0558e0`.
