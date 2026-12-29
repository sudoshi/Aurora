# Rollback procedure

Use this runbook when sign-in, access boundaries, data integrity, event delivery or health checks regress after a release. Obtain direct approval before touching a live service. Record the target revision, cause, last good revision, existing database schema and recovery owner.

## Containment

Pause invitations and writes through the approved site procedure. Preserve current logs, source revision, image references, release settings and a fresh backup. Keep private material in the restricted operations system. If a shared dependency is involved, coordinate its owner before changing it.

## Choose the recovery path

| Condition | Action |
|---|---|
| New code, compatible schema | Rehearse the previous pinned image set against a restored copy. Check sign-in, a case, a viewer-disabled study, a message and the job queue. Redeploy the matching web, PHP, Reverb, worker and AI versions as one approved change. |
| Additive columns, old code tolerates them | Retain new columns and audit rows. Roll back application code only after a compatibility test. Stop if old behavior would ignore consent or release flags. |
| Data conversion, removed fields or incompatible semantics | Restore the last good database **and** matching storage to a separate target. Reconcile writes since the backup. Switch only when counts, histories and access controls are verified. |
| No trustworthy previous revision | Keep the service unavailable and escalate. Do not substitute the nearest tag or an unreviewed branch. |

A downgrade that drops consent events, disclosure records or board reviews is refused when the tables or fields contain data. Code predating release membership can re-expose retired ClinVar rows. Earlier unknown-build behavior, viewer access rules and the historical Orthanc proxy make blind rollback to a June tag inappropriate.

## Independent rehearsal

For the synthetic stack use `scripts/beta.sh backup` and `scripts/beta.sh restore-test` before upgrading. The [restore drill](restore-drill.md) uses a separate database and never switches the running stack. A previous candidate can be started in a second project with its own state directory and port. A fresh project has no access to the first project's volumes.

For a connected release use the [site backup procedure](backup-restore.md), rehearse on an approved recovery host and verify compatibility before any switch. Never improvise a reverse migration over the active database. The workflow's deployment is manual and does not run on a normal push.

## Verify and close

Check readiness, migration compatibility, audit writes, worker and scheduler, failed jobs, websocket delivery, generated assets and the correct environment markers. Test both an operator and an ordinary account. Confirm optional services remain disabled unless independently approved. Record downtime, reconciliation, recovery time, unresolved items and the next owner before reopening access.
