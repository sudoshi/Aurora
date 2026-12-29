# ClinVar reference refresh

**Synthetic beta** uses only local fixtures. External downloads and scheduled refreshes are disabled. Use local variant search, the pathogenic filter, upload review and offline tests. Keep the first connected refresh supervised.

## Source and assembly

The importer uses the full `vcf_GRCh38/clinvar.vcf.gz` file. PAPU covers other sequence categories, including patches, alternate loci, pseudoautosomal regions and unplaced sequences. It cannot serve as a pathogenicity filter. See [NCBI's file description](https://www.ncbi.nlm.nih.gov/books/NBK431032/) and [ClinVar download scope](https://www.ncbi.nlm.nih.gov/clinvar/docs/downloads/). Pathogenic filtering happens after import. The VCF is only one representation of the archive.

Only current GRCh38 rows contribute to cache status and reference search. Coordinate matching requires a confirmed compatible assembly. An absent or contradictory assembly never silently acquires GRCh38. A contradictory upload is refused. A reference VariationID can be checked against the GRCh38 cache independently of patient coordinates.

## Connected operation

- Before enabling any downloads, apply the reviewed schema updates, provision storage and network access, and ensure a steward is ready to review new alerts. Review historical default builds and legacy reference rows separately. The migration leaves existing patient interpretations in place.
- An administrator can request a full refresh through `POST /api/genomics/clinvar/sync`. Expect 202 for queued and 409 for already queued. A request for the old companion file returns 422. Poll `GET /api/genomics/clinvar/status` only while queued or running.
- The job uses `genomics`, one attempt and a 3,600-second timeout. Set the queue reservation longer than the job. The supplied Redis setting is 3,660 seconds. Allow a worker to finish when stopping it.
- Outside synthetic mode, `genomics:refresh-evidence` runs Sundays at 02:00 in the scheduler timezone. Recent complete GRCh38 runs satisfy the freshness check. A six-day lookback tolerates a weekly job that finished later than it started. Failed, wrong-build and old companion runs do not establish freshness.
- The downloader allows up to 600 seconds. The importer checks the file, takes a transaction lock, writes batches, updates the sync record and retires missing variants atomically. Release membership uses the sync ID, so two runs within one second remain distinct. Rows from earlier builds are left intact.
- A damaged, empty or implausibly small release leaves the prior release in place. A release with fewer than half as many usable entries as the current set is refused. Check the source and disk before retrying. Never disable this check to get a green status.

## Review after a run

Record inserted, updated, skipped and retired counts from the sync log. `variants_skipped` includes multi-allelic records and alleles over 500 characters. Those records have no local reanalysis by VariationID. `variants_retired` counts previously current rows missing from the new release. Rows remain for traceability and can become current again.

The transition migration quarantines legacy alleles of exactly 500 characters because prior imports may have truncated them. A fresh valid release restores exact matches. Withdrawal alone neither rewrites historical patient classifications nor raises a reclassification alert. Review affected historical interpretations before using them. A rollback that loses the currency fields requires a fresh reconciliation before resuming reference access.

Tests use generated files and simulated downloads. No live NCBI release was ingested for this beta. Record peak disk use, database growth, runtime and the change in review volume during the first supervised run.
