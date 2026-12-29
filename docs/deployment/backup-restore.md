# Backup and recovery for a connected site

For a **private synthetic beta** use [the tested isolation and restore drill](restore-drill.md). This document addresses a separately approved site using PostgreSQL and persistent storage. Confirm the current topology, schema ownership and retention requirements before applying a host procedure. Automated beta checks never connect to a host patient database.

## Capture a consistent recovery set

1. Record the deployment revision, image digests, PostgreSQL major version, extension versions, role grants and migration inventory. Identify external dependencies such as the read-only OMOP vocabulary and any PACS archive. Maintain their own recovery instructions.
2. Use the site backup identity and approved credential store. Take a consistent custom-format database dump and a coordinated copy of private uploads and public avatar storage. Keep a record of queue state, outstanding jobs, configuration and the separately protected application key.
3. For the historical host layout the OMOP vocabulary was restored independently. Exclude `omop` from the application dump only when that separate snapshot and the database grants have been verified. The application must never write to the vocabulary schema.
4. Check archive readability with `pg_restore --list` and file integrity against a manifest. Record time and sizes, then store an encrypted off-host copy with restricted access. A readable archive is only the first check.
5. Agree recovery time, acceptable data loss and retention with the site owner. Daily backup, 14 daily copies and a monthly restore rehearsal are starting proposals, subject to local requirements and holds. Inspect effective scheduling and alert on missed runs.

## Restore a copy

Use an approved isolated recovery environment with outbound integrations, delivery, scheduler and workers disabled. Provision the same extensions and grants. Use a **new empty database** identified by a recovery-specific service configuration. Run a restore with errors treated as fatal. A template for the recovery operator is below.

```bash
pg_restore --list "$APPROVED_RECOVERY_ARCHIVE" > "$PRIVATE_DIRECTORY/inventory"
pg_restore --exit-on-error --no-owner --dbname="service=aurora_rehearsal" "$APPROVED_RECOVERY_ARCHIVE"
```

The service entry must point exclusively at the newly provisioned recovery database. Do not place a password in the command. Restore private and public storage to separate recovery paths. Compare table and file counts, checksums, migration history, consent and disclosure events, case assignments, encrypted-field readability and representative attachments. Keep results and recovery materials restricted.

## Decide whether to cut over

Measure actual recovery time and reconcile changes after the backup. Review active sessions, cache contents and queued work to avoid replaying side effects. Approve a recovery switch only with a verified application and data pair, named approver and explicit rollback route. Follow [rollback](rollback.md) for validation and reopening. Dispose of recovery copies only under the approved retention procedure.
