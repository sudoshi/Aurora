---
id: genomic-tumor-board
title: Genomic tumor board
section: Genomic medicine
order: 370
route: /genomics/tumor-board
status: available
summary: Assembles a single patient's molecular profile, Tier I and Tier II actionable genes, same-gene peer survival summaries, and top peer drug exposures.
---

## Purpose

The genomic tumor board view (labeled `Molecular board` in navigation) compiles a single patient's recent genomic variants alongside descriptive outcomes and drug-exposure patterns observed among other patients in Aurora who carry a variant in any of the same genes.

## Using it

1. Open `Molecular board` from the `Evidence` group in the left sidebar (or click `Compare with similar patients` in a patient record's `Genomics` view).
2. Choose a patient from `Patients with recorded variants`, or search by name, MRN, or ID and click `Load panel`.
3. Review the patient summary, `Recorded Tier I/II` gene badges, and `Recorded variants` table (up to the newest 200 variants), or click `Open record` to open the full chart.
4. Inspect `Outcomes in molecularly similar patients` (shared gene, peer count, median survival in months or `Not reached`, and recorded deaths) alongside `Drugs they received`.
5. Click `All patients` to pick another patient, or follow through to [Variant classification](/handbook/variant-classification) or [Cases](/handbook/cases) to record formal board decisions.

## Data

`GET /api/genomics/tumor-board/{patient}` (`GenomicAnalysisController::tumorBoard` -> `GenomicAnalysisService::panel`) returns:

| Field | Contents |
|---|---|
| `person_id`, `demographics` | Patient identifier and `{"Sex": patient.sex}` (or `null` when `sex` is absent). |
| `variants`, `truncated` | Up to `200` newest rows (`PANEL_LIMIT = 200`, ordered by `id DESC`) from `clinical.genomic_variants`; `truncated = true` if the patient has more than 200 variants. |
| `actionable_genes` | Unique uppercase non-`UNKNOWN` genes among the returned rows where `actionability` strictly equals `'Tier I'` or `'Tier II'`. |
| `evidence_summary` | Deterministic text stating variant count, truncation if any, and that comparisons are descriptive only. |
| `similar_patients` | Per-gene array of `{gene, n_similar, median_survival_days, event_rate}` computed over *other* patients (`patient_id != patient.id`) sharing that gene and having valid visit intervals. |
| `drug_patterns` | Top 10 drugs (`limit(10)`) across distinct peer patients sharing any of the patient's genes, with `n` and `pct = round(100 * n / total_peer_patients, 1)`. |

## Method

### Peer median survival (`GenomicAnalysisService::similarOutcomes`)

For each gene present in the patient's (up to 200) variants, Aurora selects all other patients (`patient_id != target.id`) carrying a record in that gene and joins them with `intervals()` (first visit admission to recorded death or last encounter). Rows are grouped by `(gene, t)` and evaluated by the Kaplan-Meier product-limit estimator [1]:

```text
Symbols:
  R = risk set size (initialized to total peer patients with valid visit intervals)
  S = survival probability (initialized to 1.0)
  n_k, e_k = total peers leaving at day t_k and deaths among them

For each distinct t_k in ascending order:
  S = S * (1 - e_k / R)
  if median is null and S <= 0.5 + 1e-12:
      median = t_k
  R = R - n_k
```

Tied censored observations at day `t_k` remain in `R` while `e_k` is evaluated and are subtracted afterward (`R = R - n_k`). If `S` never drops to `0.5` or below, `median_survival_days` is `null`.

### Peer drug patterns (`GenomicAnalysisService::drugPatterns`)

Takes the distinct set of peer patients across *all* of the target patient's genes (`total`), joins with valid non-future medication exposures (`clinical.medications` where `start_date <= CURRENT_DATE` and death is null or after `first_start`), counts distinct patients per `drug_name`, and returns the top 10 ordered by `n DESC, drug ASC`.

### Worked example

Suppose a patient carries a variant in *EGFR*, and four other patients with *EGFR* variants have observed visit intervals `(30 days, died)`, `(30 days, censored)`, `(60 days, died)`, `(90 days, censored)`:

```text
t = 30: R = 4, e = 1 -> S = 1.000 * (1 - 1/4) = 0.750  (> 0.5); R -> 2
t = 60: R = 2, e = 1 -> S = 0.750 * (1 - 1/2) = 0.375  (<= 0.5) -> median_survival_days = 60; R -> 1
t = 90: R = 1, e = 0 -> S = 0.375 * (1 - 0/1) = 0.375  -> R -> 0

Output row: {gene: "EGFR", n_similar: 4, median_survival_days: 60, event_rate: 0.5}
```

## Interpretation

Peer comparisons match on gene symbol only, not on exact variant, zygosity, cancer type, or stage. A high frequency of a drug in `drug_patterns` reflects historical prescribing in peers carrying any variant in the same genes, not therapeutic recommendation or efficacy.

## Limits

- Only the patient's 200 most recent variants (`PANEL_LIMIT = 200`) are included in the panel, actionable-gene list, and peer-gene set; if a patient has more than 200 variants, older variants do not contribute to `similar_patients` or `drug_patterns`.
- `variants` items set `hgvs_c`, `hgvs_p`, `clinvar_id`, and `clinvar_significance` to `null` (returning `clinical_significance` and `variant_class = actionability`).
- `actionable_genes` checks strict string equality against `'Tier I'` and `'Tier II'` on `actionability`; variants lacking populated `actionability` strings do not appear in `actionable_genes` even if `clinical_significance = 'pathogenic'`.
- Peer matching ignores specific variant changes and disease diagnosis.

## Access and audit

`GET /api/genomics/tumor-board/{patient}` requires `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), and `audit.phi:genomics` (`LogPhiAccess`, `phi.access`).

Related capabilities: [Genomic cohort analysis](/handbook/genomic-cohort-analysis), [Variant table and actionability](/handbook/variant-table-and-actionability), [Gene-drug interactions](/handbook/gene-drug-interactions).

## References

1. Kaplan EL, Meier P. Nonparametric Estimation from Incomplete Observations. *Journal of the American Statistical Association*. 1958;53(282):457-481. doi:10.1080/01621459.1958.10501452.

## Implementation sources

- `backend/app/Services/Genomics/GenomicAnalysisService.php` (`PANEL_LIMIT`, `panel`, `similarOutcomes`, `drugPatterns`, `intervals`, `carriers`, `exposures`)
- `backend/app/Http/Controllers/GenomicAnalysisController.php` (`tumorBoard`)
- `backend/routes/api.php` (Genomics analysis route group)
- `frontend/src/features/genomics/pages/TumorBoardPage.tsx` (`TumorBoardPage`, `PatientPicks`, `Evidence`)
