---
id: radiogenomics
title: Radiogenomics
section: Genomic medicine
order: 380
route: /genomics
status: limited
summary: Combines a patient's genomic variants, imaging studies, drug eras, and gene-drug interaction matches into a single panel with rule-based drug considerations.
---

## Purpose

Radiogenomics brings a patient's genomic variants, longitudinal imaging study inventory, drug-era timeline, and known gene-drug sensitivity or resistance records (structured using OncoKB-style evidence levels [1]) into one view so multidisciplinary teams can inspect targeted therapies alongside imaging history, motivated by clinical radiogenomic correlation workflows [2].

## Using it

1. Open a patient record and choose `Genomics` in the patient record navigation list.
2. Review `Recorded classifications` and the `Pathogenic or oncogenic` cards (including `Associated drugs this patient has received` and reference drug associations).
3. Inspect `Drugs to discuss` (`Consider`, `Avoid`, and `Why`) as gene-level research prompts requiring clinical verification.
4. Expand `Treatment history` to inspect recorded drug eras with matching genomic interactions, and inspect `Imaging to read beside the variants` for linked imaging studies.
5. Use `Abby's genomic briefing` (`Generate briefing` outside synthetic beta), `FHIR report`, or `Compare with similar patients` for export or cohort comparison.

## Data

`GET /api/radiogenomics/patients/{patientId}` (`RadiogenomicsService::getPatientPanel`) reads four clinical tables:

| Source table | Fields used | Notes |
|---|---|---|
| `clinical.patients` | `id`, `first_name`, `last_name`, `date_of_birth`, `sex` | Mapped to `demographics.gender` from `$patient->sex`. |
| `clinical.genomic_variants` | `id`, `gene`, `variant`, `variant_type`, `clinical_significance` | Normalized via `RecordedSignificance::NORMALIZED` and ordered by `pathogenic` / `pathogenic/likely_pathogenic` / `oncogenic` / `oncogenic/likely_oncogenic` (`0`), `likely_pathogenic` / `likely_oncogenic` (`1`), `vus` / `uncertain_significance` (`2`), other (`3`), then `gene ASC`. |
| `clinical.imaging_studies` (+ `imagingMeasurements`) | `id`, `modality`, `study_date`, `description`, `body_part`, measurement count | Ordered by `study_date DESC`. |
| `clinical.drug_eras` | `drug_name`, `era_start`, `era_end` | Computes `total_days = round((strtotime(era_end) - strtotime(era_start)) / 86400)` when `era_end` is present. |
| `clinical.gene_drug_interactions` | `gene`, `variant_pattern`, `drug`, `relationship`, `evidence_level`, `mechanism`, `source`, `last_verified_at` | Matched by uppercase gene symbol and `variant_pattern`. |

## Method

### Variant-to-drug correlation (`buildCorrelations` and `patternMatches`)

1. Collects unique uppercase `gene` values across the patient's variants and loads all rows in `clinical.gene_drug_interactions` matching those genes.
2. For each `(variant, interaction)` pair matching on `strtoupper(gene)`, checks `patternMatches(interaction.variant_pattern, variant)`:
   - If `variant_pattern` is `null` or `'*'`, the interaction applies unless the recorded significance is benign (`RecordedSignificance::isBenign`) or uncertain (`RecordedSignificance::isUncertain`). A variant with no recorded significance still matches, so a resistance association is not lost with a missing label.
   - Otherwise, the interaction applies only when `variant.variant` contains `variant_pattern` (case-insensitive `stripos`) or when `HgvsProtein::parse` reads the same amino-acid substitution from both, so `G12C` matches `p.Gly12Cys`.
3. For matching pairs, searches the patient's `drug_eras` for the first exposure where `strtolower(drug_name)` contains `strtolower(interaction.drug)` (`str_contains`) and records `patient_received_drug`, `drug_start`, and `drug_end`.

### Rule-based considerations (`buildRecommendations`)

Filters variants using `RecordedSignificance::isPathogenic(variant.clinical_significance)` (matching `pathogenic`, `likely_pathogenic`, `pathogenic/likely_pathogenic`, and the somatic equivalents `oncogenic`, `likely_oncogenic`, and `oncogenic/likely_oncogenic` regardless of case or spaces/underscores). For each such variant:

```text
drugs_avoid    = unique drug_name where relationship = "resistant"
drugs_consider = unique drug_name where relationship in {"sensitive", "partial_response"}

If both drugs_avoid and drugs_consider are empty:
    emit no recommendation
Else:
    recommendation_type = "avoid_and_consider" if drugs_avoid is non-empty
                          "consider"           otherwise
```

## Interpretation

Correlations require both a matching gene symbol and a matching `variant_pattern` (where `'*'` excludes only variants recorded as benign or uncertain), and match drug exposures by case-insensitive substring against `drug_eras`. They do not verify tumor-type indication or imaging response correlation.

## Limits

- **No imaging-to-drug statistical coupling.** Unlike quantitative radiogenomic modeling studies that correlate imaging phenotypes with gene expression or mutation programs [2], Aurora lists imaging studies alongside variants and drug eras without computing radiomic-genomic associations or linking imaging response trajectories to specific drugs.
- **Substring matching on non-wildcard patterns and drug names.** Specific `variant_pattern` values use `stripos`, then a parsed protein substitution, against `variant.variant` and drug exposure matching uses `str_contains` against `drug_eras.drug_name`, and recommendations do not check tumor-type eligibility required by OncoKB therapeutic levels [1].
- **Depends on `clinical.drug_eras`.** Patients whose medications exist only in `clinical.medications` (without populated `clinical.drug_eras` rows) show empty `drug_exposures` and `patient_received_drug = false`.

## Access and audit

`GET /api/radiogenomics/patients/{patientId}` and `GET /api/radiogenomics/variant-drug-interactions` require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), and `audit.phi:radiogenomics` (`LogPhiAccess`, `phi.access`).

Related capabilities: [Gene-drug interactions](/handbook/gene-drug-interactions), [Imaging studies](/handbook/imaging-studies), [Response assessment](/handbook/response-assessment), [Variant table and actionability](/handbook/variant-table-and-actionability).

## References

1. Chakravarty D, Gao J, Phillips SM, et al. OncoKB: A precision oncology knowledge base. *JCO Precision Oncology*. 2017. doi:10.1200/PO.17.00011 (PMID: 28890946).
2. Segal E, Sirlin CB, Ooi C, et al. Decoding global gene expression programs in liver cancer by noninvasive imaging. *Nature Biotechnology*. 2007;25(6):675-680. doi:10.1038/nbt1306 (PMID: 17515910).

## Implementation sources

- `backend/app/Services/RadiogenomicsService.php` (`getPatientPanel`, `buildCorrelations`, `patternMatches`, `buildRecommendations`, `buildRationale`)
- `backend/app/Services/Genomics/RecordedSignificance.php` (`NORMALIZED`, `PATHOGENIC`, `isPathogenic`, `isBenign`, `isUncertain`)
- `backend/app/Services/Genomics/Acmg/HgvsProtein.php` (`parse`)
- `backend/app/Http/Controllers/RadiogenomicsController.php` (`patientPanel`, `variantDrugInteractions`)
- `backend/routes/api.php` (Radiogenomics route group)
- `frontend/src/features/patient-profile/components/PatientGenomicsTab.tsx` (`PatientGenomicsTab`)
- `frontend/src/features/genomics/components/PrecisionRecommendations.tsx`
- `frontend/src/features/genomics/components/TreatmentTimeline.tsx`
- `frontend/src/features/genomics/components/ActionableVariantCard.tsx`
- `frontend/src/features/genomics/components/GenomicBriefing.tsx`
