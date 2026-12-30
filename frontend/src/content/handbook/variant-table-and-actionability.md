---
id: variant-table-and-actionability
title: Variant table and actionability
section: Genomic medicine
order: 310
route: /genomics
status: available
summary: Filters imported genomic variants by patient, upload, gene, and normalized recorded significance, summarizes per-patient buckets, and manages saved criteria.
---

## Purpose

The variant table gives clinicians a searchable view of imported and seeded variants across patients, grouped by their explicit recorded clinical significance labels (`pathogenic`, `uncertain`, `unclassified`, and `other`) alongside somatic actionability tier labels (`Tier I` through `Tier IV`, referencing the AMP/ASCO/CAP somatic interpretation framework [1]), saved genomic cohort criteria, and links into per-variant [Variant classification](/handbook/variant-classification) and [Reanalysis alerts](/handbook/reanalysis-alerts).

## Using it

1. Open `Genomics` from the `Evidence` group in the left sidebar (tabs: `Variants`, `Drug associations`, `Cohort criteria`, `Uploads`, `ClinVar reference`) and review the top figures (`Variants`, `Pathogenic or likely`, `Uncertain significance`, `Need patient matching`, `Files uploaded`) and most often recorded gene chips.
2. On `Variants`, filter `All variants` by gene symbol or recorded classification (`Pathogenic`, `Likely pathogenic`, `Pathogenic / Likely pathogenic (combined)`, `Oncogenic`, `Likely oncogenic`, `Uncertain significance`, `Likely benign`, `Benign`).
3. Expand any variant row to inspect `ACMG classification` (`Classify variant`, `Add a criterion`, `Sign off`, `Start a new classification`, `History`), `Variant record` details, `Drugs associated with <gene>`, `Reanalysis tracking` (`Resolve identifiers`), and `Interpretation` (`Ask Abby to interpret`, disabled in synthetic beta).
4. Choose `Genomics` in a patient record's navigation list to inspect `Recorded classifications` (with truncation notices when a bucket exceeds 100 variants), `Drugs to discuss`, `Abby's genomic briefing`, `Reanalysis alerts`, `Treatment history`, `Imaging to read beside the variants`, `All variants`, and actions `Compare with similar patients` and `FHIR report`.
5. Open `Cohort criteria` to create (`New criterion`), `Edit`, or `Delete` saved molecular definitions; criteria stay private to their author unless shared with the workspace.

## Data

### Endpoints and tables

| Endpoint | Source table | Parameters / output |
|---|---|---|
| `GET /api/genomics/stats` | `clinical.genomic_variants`, `clinical.genomic_uploads` | `total_variants`, `pathogenic_count`, `vus_count`, `total_uploads`, `mapped_variants`, `review_required`, `uploads_by_status`, `top_genes` (top 10). |
| `GET /api/genomics/variants` | `clinical.genomic_variants` | Filterable by `upload_id`, `person_id`, `gene` (exact case-insensitive), `clinvar_significance` (normalized via `RecordedSignificance::applyFilter`), `mapping_status` (`mapped` or `unmapped`); paginated `1`..`100` (default `25`), ordered by `id DESC`. |
| `GET /api/genomics/variants/{id}` | `clinical.genomic_variants` | Single formatted variant record. |
| `GET /api/genomics/patients/{patient}/variant-summary` | `clinical.genomic_variants` | Exact per-bucket totals (`total_variant_count`, `pathogenic_count`, `uncertain_count`, `unclassified_count`, `other_count`), up to `100` newest variants each in `pathogenic` and `uncertain`, and boolean truncation flags (`pathogenic_truncated`, `uncertain_truncated`). |
| `GET/POST/PUT/DELETE /api/genomics/criteria` | `clinical.genomic_criteria` | Saved cohort definitions (`name`, `criteria_type`, `criteria_definition`, optional nullable `description` that can be cleared on update, and `is_shared`). Scoped by `SharedByAuthor`: private to `created_by` until `is_shared = true`, administrators see all, and only the author or an administrator can edit or delete. |

## Method

### Recorded-significance normalization (`RecordedSignificance`)

`RecordedSignificance` normalizes `clinical_significance` in PostgreSQL by trimming whitespace, lowercasing, and collapsing runs of whitespace or underscores into a single underscore (`NORMALIZED`), then assigns every row to one of four mutually exclusive buckets:

```text
Symbols:
  s = lower(regexp_replace(btrim(coalesce(clinical_significance, '')), '[[:space:]_]+', '_', 'g'))

Bucket assignment:
  pathogenic    if s in {'pathogenic', 'likely_pathogenic', 'pathogenic/likely_pathogenic',
                          'oncogenic', 'likely_oncogenic', 'oncogenic/likely_oncogenic'}
  uncertain     if s in {'vus', 'uncertain_significance'}
  unclassified  if s = ''
  other         otherwise (for example, benign, likely_benign, conflicting, drug_response)
```

When filtering `GET /api/genomics/variants?clinvar_significance=<text>`, `RecordedSignificance::applyFilter` applies the same normalization and treats `vus` and `uncertain_significance` as aliases of one another while matching all other labels strictly.

For a single patient, `RecordedSignificance::forPatient` runs a single PostgreSQL window-function query (`count(*) over (partition by bucket)` and `row_number() over (partition by bucket order by id desc)`) so counts, truncation flags, and the up-to-100 variant lists in `pathogenic` and `uncertain` come from one consistent snapshot.

### Optional AI interpretation and genomic briefing (disabled in synthetic beta)

Outside synthetic beta mode, the AI service exposes `POST /api/ai/decision-support/interpret-variant` (`variant_interpreter.py`) and `POST /api/ai/decision-support/genomic-briefing` (`genomic_briefing.py`). In `AiProxyController::proxy`, `decision-support/genomic-briefing` returns Hypertext Transfer Protocol (HTTP) status 403 when `beta.synthetic = true`; when enabled, it cross-checks `total_variant_count`, `pathogenic_count`, and `pathogenic_truncated = false` against `RecordedSignificance::forPatient` before forwarding so a partial or stale variant list is rejected with HTTP 422.

## Interpretation

Bucket labels reflect only the string currently stored in `clinical.genomic_variants.clinical_significance`. A `pathogenic` label does not establish therapeutic actionability, a missing or `unclassified` record does not represent a negative genetic test, and `clinvar_significance` in API responses mirrors `clinical_significance` even when populated from an uploaded file rather than ClinVar.

## Limits

- `GenomicsController::formatVariant` always returns `null` for `hgvs_c`, `hgvs_p`, `sample_id`, `variant_class`, `consequence`, `quality`, `filter_status`, `read_depth`, `clinvar_id`, `cosmic_id`, and `measurement_concept_id` because those columns are not stored on `clinical.genomic_variants`.
- `variantSummary` caps both `pathogenic` and `uncertain` lists at `100` rows (`RecordedSignificance::LIMIT = 100`); patients with more than 100 variants in a bucket set the corresponding `*_truncated` flag and require paginated queries via `/api/genomics/variants?person_id=<id>`.
- AI variant interpretation and model-generated genomic briefings are off in a synthetic beta unless a model is connected. The hosted beta uses Google Gemini.
- Actionability tier labels displayed in the table reflect stored source metadata rather than automated re-derivation of AMP/ASCO/CAP Tier I-IV somatic evidence rules [1].

## Access and audit

All endpoints require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), and `audit.phi:genomics` (`LogPhiAccess`: `phi.access` on `GET`, `phi.write` on `POST`/`PUT`/`DELETE`). Saved cohort criteria enforce `SharedByAuthor`: a criterion is private to its author (`created_by`) until `is_shared = true`, `admin` and `super-admin` see all criteria, and only the author or an administrator can edit (`PUT`) or delete (`DELETE`) a criterion (non-authors receive HTTP 403 on shared criteria and HTTP 404 on private criteria). Proxied AI interpretation endpoints carry `throttle:30,1` and `audit.phi:ai`.

Related capabilities: [Genomic uploads](/handbook/genomic-uploads), [Variant classification](/handbook/variant-classification), [ClinVar reference](/handbook/clinvar-reference), [Genomic tumor board](/handbook/genomic-tumor-board).

## References

1. Li MM, et al. Standards and guidelines for the interpretation and reporting of sequence variants in cancer: a joint consensus recommendation of the Association for Molecular Pathology, American Society of Clinical Oncology, and College of American Pathologists. *Journal of Molecular Diagnostics*. 2017. doi:10.1016/j.jmoldx.2016.10.002 (PMID: 27993330).

## Implementation sources

- `backend/app/Services/Genomics/RecordedSignificance.php` (`LIMIT`, `NORMALIZED`, `PATHOGENIC`, `totals`, `isPathogenic`, `isBenign`, `isUncertain`, `applyFilter`, `forPatient`)
- `ai/app/services/variant_labels.py` (`DISEASE_CAUSING_LABELS`)
- `backend/app/Models/Concerns/SharedByAuthor.php` (`scopeVisibleTo`, `isEditableBy`)
- `backend/app/Models/Clinical/GenomicCriteria.php`
- `backend/app/Http/Controllers/GenomicsController.php` (`stats`, `listVariants`, `variantSummary`, `showVariant`, `listCriteria`, `storeCriterion`, `updateCriterion`, `destroyCriterion`, `formatVariant`)
- `backend/app/Http/Controllers/AiProxyController.php` (`proxy`)
- `ai/app/services/variant_interpreter.py` (`interpret_variant`)
- `ai/app/services/genomic_briefing.py` (`generate_briefing`)
- `frontend/src/features/genomics/pages/GenomicsPage.tsx`
- `frontend/src/features/patient-profile/components/PatientGenomicsTab.tsx`
- `frontend/src/features/genomics/components/GenomicVariantTable.tsx`
- `frontend/src/features/genomics/components/VariantExpandedRow.tsx`
- `frontend/src/features/genomics/components/GenomicCriteriaPanel.tsx`
- `frontend/src/features/genomics/components/CriterionDialog.tsx`
- `frontend/src/features/genomics/components/ActionableVariantsPanel.tsx`
- `frontend/src/features/genomics/components/GenomicBriefing.tsx`
- `frontend/src/features/genomics/components/VariantInterpretation.tsx`
- `frontend/src/features/genomics/components/CanonicalIdentifiers.tsx`
- `backend/routes/api.php` (Genomics and AI proxy route groups)
