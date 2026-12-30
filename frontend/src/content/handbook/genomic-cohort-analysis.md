---
id: genomic-cohort-analysis
title: Genomic cohort analysis
section: Genomic medicine
order: 360
route: /genomics/analysis
status: available
summary: Computes descriptive cohort characterization, gene-by-drug exposure event rates, and unadjusted survival intervals from recorded visits and deaths.
---

## Purpose

Genomic cohort analysis provides descriptive cross-patient summaries over Aurora's local clinical and genomic tables: gene prevalence and variant-type distributions, observed follow-up intervals split by presence or absence of a recorded variant in a chosen gene, and observed death proportions stratified by gene and recorded medication exposure.

All outputs are strictly descriptive summaries of stored records. No causal treatment effect is estimated, no survival regression or confounding adjustment is performed, and absence of a variant record is never treated as a negative genotype.

## Using it

1. Open `Variant analysis` from the `Evidence` group in the left sidebar (or from the `Variant analysis` action on `Genomics`).
2. On `Survival by variant`, enter a `Gene` (default `TP53`) and optional `Exact variant text (optional)` to plot Kaplan-Meier survival from first recorded visit comparing patients with a recorded variant against sequenced patients with no matching record, or click `Show as table` to view percentages and counts followed.
3. On `Treatment-variant matrix`, enter up to 20 comma-separated `Genes` to view observed death shares and exposed patient counts across drugs (using `Show all <N> drugs` when more than 20 drugs appear).
4. On `Genomic characterization`, inspect `Genes most often recorded` (click any gene to jump to its filtered rows in `Genomics`), `Variant types`, and `Tumor mutational burden` (currently empty because assay callable-base denominators are unavailable).

## Data

| Endpoint | Inputs | Tables queried |
|---|---|---|
| `GET /api/genomics/analysis/characterization` | None | `clinical.genomic_variants` |
| `GET /api/genomics/analysis/survival` | `gene` (required, `^[a-z0-9][a-z0-9_.-]*$`, not `UNKNOWN`), optional `hgvs` (exact match against `genomic_variants.variant`, max 255 chars) | `clinical.genomic_variants`, `clinical.visits`, `clinical.patients` |
| `GET /api/genomics/analysis/treatment-matrix` | `genes[]` (1 to 20 valid non-`UNKNOWN` gene symbols) | `clinical.genomic_variants`, `clinical.medications`, `clinical.patients` |

## Method

### Observed follow-up intervals (`GenomicAnalysisService::intervals`)

Follow-up starts at the patient's earliest non-future visit admission date and ends at recorded death or last recorded encounter (never extending censoring to the current calendar date or using import timestamps as time zero):

```text
Symbols (per patient p with >= 1 non-null admission_date <= CURRENT_TIMESTAMP):
  first_day = min(admission_date)::date
  last_day  = max(discharge_date if admission_date <= discharge_date <= CURRENT_TIMESTAMP
                  else admission_date)::date
  d         = p.deceased_at::date  (may be null)

Inclusion rule:
  Include p iff d is null OR first_day <= d <= CURRENT_DATE

Observed interval and event indicator:
  t = (d if d is not null else last_day) - first_day    (days, integer >= 0)
  e = 1 if d is not null else 0
```

### Cohort survival split (`survival`)

Restricts to patients who have at least one row in `clinical.genomic_variants` AND a valid visit interval. Splits into `mutated` (`bool_or(lower(gene) = lower(target_gene) [and variant = target_hgvs])`) and `wildtype` (labeled with `comparator = 'no_matching_variant_record'`), ordered by `t ASC, e DESC`. Rejects cohorts exceeding `20,000` patients (`CHART_LIMIT = 20000`) with a validation error.

### Treatment matrix (`treatmentMatrix`)

Pairs distinct `(patient_id, upper(gene))` carriers for the requested genes with distinct `(patient_id, drug_name)` exposures having `start_date IS NOT NULL`, `start_date <= CURRENT_DATE`, and non-empty `drug_name`, retaining patients whose `deceased_at` is either null or lies in `[first_start, CURRENT_DATE]`:

```text
For each (gene, drug) cell:
  n          = count of distinct eligible patients with both gene and drug
  event_rate = count(deceased_at is not null) / n
```

### Cohort characterization (`characterization`)

Computes `total_patients` (distinct `patient_id` in `clinical.genomic_variants`), `total_variants`, top 20 non-blank non-`UNKNOWN` genes with `pct = round(100 * n / max(1, total_patients), 1)`, and counts by `variant_type` (blank mapped to `Unspecified`). Returns `tmb_distribution = []` because assay callable-base denominators are unavailable.

### Worked example

For a 4-patient gene group evaluated by `GenomicAnalysisService::similarOutcomes` (Kaplan-Meier product-limit estimator [1], where tied censored individuals are removed from the risk set only after accounting for all events at time `t`):

```text
Grouped intervals (t days, n patients leaving risk set, events deaths):
  t = 30: n = 2, events = 1   (1 death, 1 censored at day 30)
  t = 60: n = 1, events = 1   (1 death at day 60)
  t = 90: n = 1, events = 0   (1 censored at day 90)

Step-by-step product-limit calculation (initial risk = 4, S = 1.0):
  t = 30: S = 1.0  * (1 - 1/4) = 0.750   (> 0.5)   -> risk becomes 4 - 2 = 2
  t = 60: S = 0.75 * (1 - 1/2) = 0.375   (<= 0.5)  -> median_survival_days = 60; risk becomes 1
  t = 90: S = 0.375 * (1 - 0/1) = 0.375            -> risk becomes 0

Result: median_survival_days = 60, event_rate = 2 / 4 = 0.5
```

## Interpretation

- The JSON field `wildtype` is retained for backwards compatibility and explicitly carries `comparator = 'no_matching_variant_record'`. Patients in that group may have never been assayed for the gene.
- `event_rate` in the treatment matrix is a raw observed proportion of deaths without follow-up duration normalization, immortal-time adjustment, or covariate adjustment; do not interpret differences between cells as comparative drug efficacy.
- Patients without a recorded visit (`clinical.visits`) are excluded from survival intervals even if they have genomic variants and death dates.

## Limits

- Tumor mutational burden (`tmb_distribution`) is always empty (`[]`) because panel target size (callable megabases) is not stored.
- Survival queries reject cohorts larger than `20,000` patients (`CHART_LIMIT = 20000`).
- `survival` returns raw `(t, e)` point pairs; it does not compute log-rank p-values, hazard ratios, or confidence intervals on the server.
- Patients whose `deceased_at` precedes `first_day` or `first_start` (or lies in the future) are excluded silently from survival and treatment-matrix counts.

## Access and audit

All three endpoints require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), and `audit.phi:genomics` (`LogPhiAccess`, `phi.access`):

- `GET /api/genomics/analysis/characterization`
- `GET /api/genomics/analysis/survival`
- `GET /api/genomics/analysis/treatment-matrix`

Related capabilities: [Genomic tumor board](/handbook/genomic-tumor-board), [Variant table and actionability](/handbook/variant-table-and-actionability), [Outcome trajectories](/handbook/outcome-trajectories).

## References

1. Kaplan EL, Meier P. Nonparametric Estimation from Incomplete Observations. *Journal of the American Statistical Association*. 1958;53(282):457-481. doi:10.1080/01621459.1958.10501452.

## Implementation sources

- `backend/app/Services/Genomics/GenomicAnalysisService.php` (`CHART_LIMIT`, `intervals`, `survival`, `carriers`, `exposures`, `treatmentMatrix`, `characterization`, `similarOutcomes`)
- `backend/app/Http/Controllers/GenomicAnalysisController.php` (`survival`, `treatmentMatrix`, `characterization`)
- `backend/routes/api.php` (Genomics analysis route group)
- `frontend/src/features/genomics/pages/GenomicAnalysisPage.tsx` (`GenomicAnalysisPage`)
- `frontend/src/features/genomics/components/SurvivalTab.tsx`
- `frontend/src/features/genomics/components/SurvivalChart.tsx`
- `frontend/src/features/genomics/components/TreatmentMatrixTab.tsx`
- `frontend/src/features/genomics/components/CharacterizationTab.tsx`
- `frontend/src/features/genomics/utils/survival.ts` (`computeKM`, `survivalAt`, `atRisk`, `timeAxis`)
