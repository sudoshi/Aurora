---
id: genomic-uploads
title: Genomic uploads
section: Genomic medicine
order: 300
route: /genomics
status: available
summary: Parses uploaded VCF, MAF, CSV, TSV, and FHIR Genomics files on a queue, matches sample identifiers to patients, and imports variants by genome build.
---

## Purpose

Genomic uploads ingest patient variant files (including Variant Call Format (VCF) [1], Mutation Annotation Format (MAF), delimited tables, and HL7 FHIR Genomics JSON) into Aurora through a four-stage pipeline: asynchronous file parsing into a staging table, deterministic sample-to-patient matching, controlled import into `clinical.genomic_variants`, and optional annotation against the local ClinVar cache. Coordinates are bound to a confirmed genome assembly (`GRCh37` or `GRCh38`) and never guessed when absent.

## Using it

1. Open `Genomics` from the `Evidence` group in the left sidebar and click `Upload variants` (or open the `Uploads` tab).
2. Choose or drop a variant file (up to 50 MB), confirm `File format` (`VCF`, `MAF`, `cBioPortal MAF`, `CSV`, `TSV`, or `FHIR Genomics`), optionally select `Genome build` (`Unknown`, `GRCh37 / hg19`, or `GRCh38 / hg38`) and `Sample ID (optional)`, and click `Upload & parse`.
3. Open the uploaded file from the `Uploads` tab once parsing completes to inspect `Variants read`, `Matched to a patient`, `Need review`, any parse warnings for skipped rows, duplicates, or parse errors, and the `Variants waiting for import` table (filterable by `Every variant`, `Matched`, `Need review`, or `Not matched`) showing each staged row's match status and reason.
4. If any variants need review, inspect the `Match` column and message in `Variants waiting for import`, verify the sample ID matches a patient MRN, and click `Match persons`.
5. Once every variant is matched, click `Import to OMOP` to add them to patient records, then click `Annotate from ClinVar` (or `Annotate` on the `Uploads` tab) to copy current ClinVar classifications.
6. Delete an upload from the `Uploads` tab if you uploaded it or hold an administrator role; already-imported variants and their classifications remain in the patient record.

## Data

### Supported formats and limits

| Constraint | Value in code |
|---|---|
| Max file size | `51,200 KB` (50 MB) |
| Allowed file extensions | `vcf`, `maf`, `csv`, `tsv`, `txt`, `json`, `gz` |
| Accepted `file_format` values | `vcf`, `maf`, `cbio_maf`, `fhir_genomics`, `csv`, `tsv` |
| Accepted `genome_build` inputs | `GRCh38`, `GRCh37`, `hg38`, `hg19` (normalized to `GRCh38` or `GRCh37`; omitted stays `null` until inferred from file headers/rows) |
| Max allele length | `500` bases for both reference and alternate alleles (`MAX_ALLELE_LENGTH = 500`) |
| Staging batch size | `500` rows per upsert (`BATCH_SIZE = 500`) |

### Tables

- `clinical.genomic_uploads`: tracks `original_filename`, `stored_path` (`local` disk under `genomic-uploads`), `file_format`, `genome_build`, `sample_id`, `status`, `total_variants`, `mapped_variants`, `unmapped_variants`, `parsed_at`, `matched_at`, `imported_at`, `clinvar_annotated_at`, `error_message`, and `last_result`.
- `clinical.genomic_upload_variants`: staging table keyed on `(genomic_upload_id, variant_key)` holding parsed coordinates, alleles, `genome_build`, `sample_id`, `patient_id`, `mapping_status` (`matched`, `unmatched`, `review`, `imported`), `mapping_message`, and `raw_payload`.
- `clinical.genomic_variants`: destination table upserted by `(patient_id, source_type = 'upload', source_id = upload.id, chromosome, position, ref_allele, alt_allele)`.

## Method

### Step 1: Parsing and genome-build confirmation

`ProcessGenomicUploadJob` (on the `genomics` queue) invokes `GenomicUploadIngestionService::processUpload`, which parses inside a single database transaction so a failed parse leaves no partial staging rows:

- **Variant Call Format (VCF):** requires a `#CHROM` header row, splits multi-allelic `ALT` entries, skips `.` and `*` spanning-deletion placeholders, and emits one staged row per sample whose `GT` genotype carries that alternate allele index. Extracts genome build from `##reference=`, `##assembly=`, `##contig=<...,assembly=...>`, or exact GRCh37/GRCh38 chromosome contig lengths (`GenomeBuild::fromContigLength`). Conflicting builds between the file and upload selection throw an error and fail the upload.
- **Delimited formats (`maf`, `cbio_maf`, `csv`, `tsv`):** auto-detects tab versus comma delimiter from the first header line, accepts common column aliases (`chromosome`/`chrom`/`chr`, `start_position`/`position`/`pos`, `reference_allele`/`ref`, `tumor_seq_allele2`/`alternate_allele`/`alt`, `hugo_symbol`/`gene_symbol`/`gene`, `ncbi_build`/`genome_build`/`assembly`), and skips rows missing required coordinates or alleles exceeding 500 bases.
- **Fast Healthcare Interoperability Resources (FHIR) Genomics:** delegates to `FhirGenomicsParser::parse` (supports gzipped files).
- **In-file deduplication:** rows sharing the same `variant_key` increment `duplicates` and are skipped.

### Step 2: Deterministic person matching (`resolvePatient`)

For each staged variant's `sample_id`, Aurora runs three exact lookups in strict order and never performs fuzzy matching:

```text
1. clinical.patient_identifiers where identifier_value = sample_id
   and identifier_type in {genomic_sample, sample_id, tumor_sample_barcode,
   normal_sample_barcode, mrn, external_id, source_id}:
     1 distinct patient_id  -> matched
     >1 distinct patient_id -> review (ambiguous; patient_id stays null)
2. clinical.patient_identifiers where identifier_value = sample_id (any type):
     1 distinct patient_id  -> matched
     >1 distinct patient_id -> review
3. clinical.patients where mrn = sample_id:
     found                  -> matched
     otherwise              -> unmatched
```

Before import completes, `GET /api/genomics/uploads/{id}/staged-variants` (`GenomicsController::stagedVariants`) returns paginated rows from `clinical.genomic_upload_variants` ordered by `id` (`per_page` 1 to 100, default 25, optionally filtered by `mapping_status`), including `sample_id`, `mapping_status`, `mapping_message`, coordinates, alleles, `gene_symbol`, `variant`, `zygosity`, `allele_frequency`, `clinical_significance`, and the matched patient's `id`, `first_name`, `last_name`, and `mrn`.

### Step 3: Import and ClinVar annotation

- `importToOmop` refuses to run with Hypertext Transfer Protocol (HTTP) status 409 if any staged row has `patient_id IS NULL` or `mapping_status` not in `matched` or `imported`. Missing gene symbols are stored as `UNKNOWN` (`GenomicVariant::UNKNOWN_GENE`). On re-import, a staged row with `clinical_significance = null` preserves any previously written `clinical_significance`.
- `annotateClinVar` updates only `clinical.genomic_variants` rows from that upload where `clinical_significance IS NULL`, matching exact `(chromosome, position, ref_allele, alt_allele, genome_build)` against `clinical.clinvar_variants` where `is_current = true`. Variants with `genome_build IS NULL` are left unannotated and counted under `build_unconfirmed`.

## Interpretation

Upload statuses normalize legacy values (`uploaded` -> `pending`, `processing` -> `parsing`, `completed` -> `mapped`) into the workflow states `pending`, `parsing`, `review`, `mapped`, `imported`, and `failed`. An upload stays in `review` whenever at least one staged variant is unmatched or ambiguously matched to multiple patients.

## Limits

- **Deleting an upload leaves its imported variants and their classifications in the patient record.** `GenomicsController::destroyUpload` deletes the stored file and `clinical.genomic_uploads` row (removing staged rows), while already-imported rows in `clinical.genomic_variants` and attached `clinical.variant_classifications` remain in the patient record.
- Alleles longer than 500 bases (such as large structural deletions or insertions) and VCF spanning-deletion markers (`*`) are skipped during parsing.
- Only `GRCh37` (`hg19`) and `GRCh38` (`hg38`) builds are supported; other genome assemblies fail parsing, and variants with an unconfirmed (`null`) build are never matched against ClinVar.
- Import is all-or-nothing on matching: even one unmatched or ambiguous staged variant blocks `POST /api/genomics/uploads/{id}/import` with HTTP 409.
- Re-uploading the same file creates a new `genomic_uploads` row with a new `source_id`, which inserts separate `clinical.genomic_variants` rows rather than deduplicating across distinct uploads.

## Access and audit

All upload endpoints require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), and `audit.phi:genomics` (`LogPhiAccess`). Deleting an upload (`DELETE /api/genomics/uploads/{id}`) is restricted to the uploader (`uploaded_by`) or `admin`/`super-admin`; all other upload endpoints follow the open clinical workspace model.

| Method | Endpoint | Audit action |
|---|---|---|
| `GET` | `/api/genomics/uploads`, `/api/genomics/uploads/{id}`, `/api/genomics/uploads/{id}/staged-variants` | `phi.access` |
| `POST` | `/api/genomics/uploads` | `phi.write` |
| `DELETE` | `/api/genomics/uploads/{id}` | `phi.write` |
| `POST` | `/api/genomics/uploads/{id}/match-persons` | `phi.write` |
| `POST` | `/api/genomics/uploads/{id}/import` | `phi.write` |
| `POST` | `/api/genomics/uploads/{id}/annotate-clinvar` | `phi.write` |

Related capabilities: [Variant table and actionability](/handbook/variant-table-and-actionability), [ClinVar reference](/handbook/clinvar-reference), [FHIR genomics report](/handbook/fhir-genomics-report).

## References

1. Danecek P, Auton A, Abecasis G, Albers CA, Banks E, DePristo MA, et al. The variant call format and VCFtools. *Bioinformatics*. 2011;27(15):2156-2158. doi:10.1093/bioinformatics/btr330 (PMID: 21653522).

## Implementation sources

- `backend/app/Http/Controllers/GenomicsController.php` (`listUploads`, `storeUpload`, `showUpload`, `stagedVariants`, `destroyUpload`, `matchPersons`, `importToOmop`, `annotateClinVar`, `formatUpload`, `normalizeUploadStatus`)
- `backend/app/Http/Requests/StoreGenomicUploadRequest.php` (`rules`, `knownExtension`)
- `backend/app/Services/Genomics/GenomicUploadIngestionService.php` (`processUpload`, `parseUpload`, `matchPersons`, `importUpload`, `annotateClinVar`, `resolvePatient`, `parseVcfRows`, `parseDelimitedRows`, `parseFhirRows`, `confirmedBuild`)
- `backend/app/Services/Genomics/GenomeBuild.php` (`ACCEPTED`, `normalize`, `fromRefSeq`, `fromContigLength`)
- `backend/routes/api.php` (Genomics route group)
- `frontend/src/features/genomics/pages/UploadDetailPage.tsx` (`UploadDetailPage`)
- `frontend/src/features/genomics/components/StagedVariantTable.tsx` (`StagedVariantTable`)
- `frontend/src/features/genomics/components/UploadsTab.tsx`
- `frontend/src/features/genomics/components/UploadDialog.tsx`
- `frontend/src/features/genomics/components/GenomicUploadsTable.tsx`
