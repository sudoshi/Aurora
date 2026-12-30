---
id: clinvar-reference
title: ClinVar reference
section: Genomic medicine
order: 330
route: /genomics
status: available
summary: Searches a local GRCh38 ClinVar mirror, annotates imported patient variants by exact coordinates and assembly, and refreshes each week from NCBI.
---

## Purpose

The ClinVar reference cache gives Aurora an offline, locally indexed copy of National Center for Biotechnology Information (NCBI) ClinVar germline variant records [1] so patient variant annotation, ACMG/AMP `PS1`/`PM5` matching, and reanalysis detection run deterministically without per-variant external network calls.

## Using it

1. Open `Genomics` from the `Evidence` group in the left sidebar and select the `ClinVar reference` tab.
2. Inspect `ClinVar Reference Database` figures (`Entries`, `Pathogenic or likely pathogenic`, `Last sync` with `companion file only` if populated from a legacy file, and latest sync counts `added`, `changed`, `skipped`, and `retired`).
3. Search by `Variant, disease or rs number` (a transcript or protein change such as `p.Met694Val` also works), filter by `Gene`, pick a classification (`Pathogenic`, `Likely pathogenic`, `Uncertain significance`, `Benign`, `Likely benign`, `Conflicting`), or toggle `Pathogenic or likely pathogenic`.
4. Annotate an imported genomic upload against the local cache from its upload detail page (`Annotate from ClinVar`) or from the `Uploads` tab (`Annotate`).
5. Administrators can click `Full sync` to queue a background GRCh38 refresh; status updates automatically while queued or running.

## Data

### Local ClinVar tables

- `clinical.clinvar_variants`: keyed uniquely on `(chromosome, position, reference_allele, alternate_allele, genome_build)`. Stores `variation_id`, `rs_id`, `gene_symbol`, `name` (ClinVar's title, with transcript and protein change, from `variant_summary.txt.gz`), `hgvs` (genomic, from `CLNHGVS`), `clinical_significance` (normalized from `CLNSIG`), `disease_name` (from `CLNDN`), `review_status` (from `CLNREVSTAT`), `is_pathogenic`, `is_current`, `last_sync_id`, and `last_synced_at` (the last two mark the release that last changed the row).
- `clinical.clinvar_sync_log`: audit log of every sync attempt (`genome_build`, `papu_only`, `source_url`, `status`, `variants_inserted`, `variants_updated`, `variants_skipped`, `variants_retired`, `error_message`, `started_at`, `finished_at`).

### Search endpoint (`GET /api/genomics/clinvar/search`)

Queries `ClinVarVariant::current()` restricted to `genome_build = 'GRCh38'`, ordered by `gene_symbol ASC, is_pathogenic DESC`, paginated `1`..`200` (default `50`), accepting `q` (max 200 characters), `gene` (prefix match, max 100), `significance` (substring match, max 100), and `pathogenic_only` (boolean).

## Method

### Atomic GRCh38 sync (`ClinVarSyncService::sync`)

A synthetic site can refresh only where its operator has connected ClinVar (`beta.clinvar_connected`), as on the hosted beta. `POST /api/genomics/clinvar/sync` dispatches `SyncClinVar` (requires `admin` or `super-admin` role, a `redis` or `database` queue driver with `retry_after > 3600` seconds, and a cache lock preventing concurrent runs). The service downloads `https://ftp.ncbi.nlm.nih.gov/pub/clinvar/vcf_GRCh38/clinvar.vcf.gz` and `tab_delimited/variant_summary.txt.gz` (600-second timeout each), loads them into a temporary table with `COPY`, and applies the differences inside a single PostgreSQL transaction protected by `pg_try_advisory_xact_lock(hashtext('clinvar-sync'))`:

```text
Parsing and filtering per VCF row:
  1. Skip if ALT contains "," (multi-allelic) or max(len(REF), len(ALT)) > 500 bases.
  2. Strip leading "chr" from chromosome (max 10 chars); take first gene from GENEINFO.
  3. Normalize CLNSIG: replace "_" with " " and take first "|"-delimited value.
  4. Pathogenicity flag:
       is_pathogenic = true  if lower(sig) contains "pathogenic"
                                and does NOT contain "conflicting"
                       false otherwise
  5. Keep one row for each (chrom, pos, ref, alt), preferring is_pathogenic = true,
     and join the GRCh38 title by VariationID.
  6. Insert new rows and update only rows whose values differ.

Safety checks before retiring missing variants:
  - Abort transaction if stored = 0.
  - Abort transaction if stored < (previous_current_count / 2) to guard against
    truncated downloads retiring half the cache.
  - Mark any GRCh38 row that is absent from this release as
    is_current = false (retained for audit, excluded from ClinVarVariant::current()).

Post-commit statistics refresh (ClinVarSyncService::refreshStatistics):
  - After the transaction commits, run VACUUM (ANALYZE) clinical.clinvar_variants
    (or ANALYZE clinical.clinvar_variants if inside a transaction) so planner
    statistics reflect the updated release; failures are logged without rolling
    back the committed sync.
```

### Patient variant annotation (`ClinVarAnnotationService`)

`annotateByPatient` and `annotateAll` update `clinical.genomic_variants` only where `clinical_significance IS NULL`, matching exact `(chromosome, position, ref_allele, alt_allele, genome_build)` against `clinical.clinvar_variants` where `is_current = true`. Variants with `genome_build IS NULL` are never matched.

### Worked example

Evaluating `ClinVarSyncService::isPathogenic` on four normalized `CLNSIG` values:

```text
"Pathogenic"                                     -> is_pathogenic = true
"Likely pathogenic"                              -> is_pathogenic = true
"Conflicting classifications of pathogenicity"   -> is_pathogenic = false
"Uncertain significance"                         -> is_pathogenic = false
```

## Interpretation

Retired ClinVar variants (`is_current = false`) remain in `clinical.clinvar_variants` for traceability but are excluded from search, upload annotation, ACMG `PS1`/`PM5` matching, and reanalysis. Existing `clinical_significance` values on `clinical.genomic_variants` are never overwritten by `ClinVarAnnotationService` or `annotateClinVar`.

## Limits

- **A synthetic site needs the operator to connect it.** Without `AURORA_CLINVAR_CONNECTED=true` (set via `BETA_CLINVAR_ENABLED=true` in the beta compose deployment), `POST /api/genomics/clinvar/sync` returns Hypertext Transfer Protocol (HTTP) status 403. The hosted beta is connected and refreshes on Tuesdays at 06:00 UTC (followed by `genomics:reanalyze-variants` at 09:00 UTC).
- **GRCh38 only for sync and search.** `ClinVarSyncService::sync` rejects non-GRCh38 builds and `papu_only = true`, and `GET /api/genomics/clinvar/search` queries `GRCh38` exclusively (although upload annotation can use any preloaded `GRCh37` current rows).
- Multi-allelic VCF rows and alleles exceeding 500 bases are skipped during sync, and `CLNSIG` takes only the first `|`-separated classification string.
- `clinvarSearch` escapes SQL `ILIKE` wildcards (`%`, `_`, `\`) via `addcslashes` in `q` (and matches `gene` as a prefix and `significance` as a substring), searching only current `GRCh38` rows.

## Access and audit

All ClinVar routes require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), and `audit.phi:genomics` (`LogPhiAccess`). `POST /api/genomics/clinvar/sync` additionally requires `admin` or `super-admin`.

| Method | Endpoint | Authorization | Audit action |
|---|---|---|---|
| `GET` | `/api/genomics/clinvar/status` | Any authenticated active user | `phi.access` |
| `GET` | `/api/genomics/clinvar/search` | Any authenticated active user | `phi.access` |
| `POST` | `/api/genomics/clinvar/sync` | `admin` or `super-admin` (blocked in a synthetic site that is not connected) | `phi.write` |

Related capabilities: [Genomic uploads](/handbook/genomic-uploads), [Variant classification](/handbook/variant-classification), [Reanalysis alerts](/handbook/reanalysis-alerts).

## References

1. Landrum MJ, et al. ClinVar: improvements to accessing data. *Nucleic Acids Research*. 2020;48(D1):D835-D844. doi:10.1093/nar/gkz972 (PMID: 31777943).

## Implementation sources

- `backend/app/Services/Genomics/ClinVarSyncService.php` (`BUILD`, `sync`, `available`, `refreshStatistics`, `stage`, `apply`, `parseVcfRow`, `normalizeSig`, `isPathogenic`)
- `backend/app/Services/Genomics/ClinVarAnnotationService.php` (`annotateByPatient`, `annotateAll`)
- `backend/app/Http/Controllers/GenomicsController.php` (`clinvarStatus`, `clinvarSearch`, `clinvarSync`)
- `backend/app/Models/Clinical/ClinVarVariant.php` (`scopeCurrent`)
- `backend/app/Models/Clinical/ClinVarSyncLog.php`
- `backend/routes/console.php` (weekly `clinvar-refresh` and `genomics:reanalyze-variants` schedules)
- `backend/routes/api.php` (Genomics ClinVar route group)
- `frontend/src/features/genomics/components/ClinVarPanel.tsx` (`ClinVarPanel`)
- `frontend/src/features/genomics/components/ClinVarSyncCard.tsx` (`ClinVarSyncCard`)
