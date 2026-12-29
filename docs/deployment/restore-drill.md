# Synthetic restore drill

Run a backup while the demonstration is quiet. Pause editing and wait for in-flight jobs. The database and filesystem are captured consecutively. They cannot represent a single consistent cut while files are changing.

```bash
scripts/beta.sh check
scripts/beta.sh backup
scripts/beta.sh restore-test
```

The backup directory contains a custom PostgreSQL dump, a compressed archive of both application storage trees, and a SHA-256 manifest. To test a particular backup, provide its directory as the second argument to `restore-test`. The default selects the latest timestamped directory.

The test validates the checksums, launches a new PostgreSQL container on no network with a temporary data directory, restores with errors fatal, checks user, patient and migration counts, and unpacks the archive as an unprivileged user. It verifies the private and public trees exist. The test instance exits at the end. It never targets the active database or mounts live volumes.

## Record of rehearsal

On 2026-12-29 the release rehearsal restored three test users, 34 generated patients, 76 migrations and both storage trees. The [hosted project](hosted-beta.md) then created `backup-20261229T171946Z`. A separate restore of that snapshot passed with two initial accounts, 33 fictional patients, 76 migrations and both storage trees. The case handoff update used `backup-20261229T175040Z` before promotion and `backup-20261229T175357Z` afterwards. Each restored to a separate, networkless instance with the same two accounts, 33 patients and 76 migrations. Both file checksums passed for each backup. The extra rehearsal records came from the browser suite and long-history fixture. Record counts change during testing.

Preserve site settings and the original source revision separately. A logical dump does not contain encryption keys, Redis queues, tokens from every external system, PACS images or remote data. This exercise does not establish off-site retention, a recovery time objective or recovery of a real host installation. Use the [host runbook](backup-restore.md) for a separately approved drill.
