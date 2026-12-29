# Data retention and lifecycle

Updated 2026-12-29. The following is an operational proposal for research deployments. The data owner must approve the applicable windows and holds. Aurora does not automatically purge clinical data or apply a legal retention policy.

| Class | Handling |
|---|---|
| Synthetic test site | Keep its project and backups separate. Preserve results until the operator has accepted the rehearsal. Obtain explicit authorization before retiring the project or its volumes. |
| Clinical records, decisions and linked files | Preserve provenance and original source references. A soft deletion is still a retained record. Restoration and deletion must include all replicas. |
| Clinical access and activity logs | Keep protected and available for the approved audit window. The earlier proposed planning windows were six years for clinical access and one to two years for operational activity. Confirm each with the owner. |
| Discovery consent | Append-only events. Withdrawal is another event. Expiry or withdrawal does not erase prior decisions. The migration refuses rollback when events exist. |
| Genomic upload, staging and reference records | Preserve the file, match and parsing decisions needed to reproduce a review. Retired reference rows remain historical. Archive only under an agreed study policy. |
| Abby conversations and decision drafts | Database history persists until managed under policy. The default 30-day context window limits the inputs to the next request. Temporary encrypted review snapshots expire after 30 minutes or successful review. |
| Broadcast and queue | Live notifications are transient in transit. Underlying messages and database notifications persist. Redis can retain failed or pending job state. Review failed-job payloads before any maintenance. |
| Imaging | The beta keeps synthetic references. Connected PACS pixel data is controlled by the PACS operator. A viewer grant expires after 15 minutes unless renewed. |
| Audio and transcripts | Ambient recording is outside the release. There is no approved collection or retention path. |
| Backups | The host runbook describes a proposed 14-daily-copy rotation. Beta archives have no automated deletion. Protect off-site copies separately and test restoration. |

Before introducing a deletion job, document a recovery procedure, scope, owner and exception process. Validate the candidate counts through a read-only dry run, obtain approval for the exact operation and record the outcome. Never prune an audit, consent or study history simply because a configured context window has elapsed.
