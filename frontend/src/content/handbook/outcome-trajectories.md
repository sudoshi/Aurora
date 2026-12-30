---
id: outcome-trajectories
title: Outcome trajectories
section: Similarity and outcomes
order: 630
route: /similarity
status: available
summary: Computes five normalized clinical outcome sub-scores (0 to 1) plus a weighted composite alongside structured clinician outcome ratings and hindsight notes.
---

## Purpose

Outcome trajectories summarize how a patient fared after clinical management by pairing five rule-based numeric sub-scores (`tumor_response`, `treatment_tolerance`, `lab_trajectory`, `disease_stability`, and `care_intensity`, each on `[0, 1]`) with a structured clinician assessment (`clinician_rating`, contributing factors, decision tags, and hindsight note). Trajectories appear alongside matched patients in [Similar patient search](/handbook/similar-patient-search).

## Using it

1. Open a patient in `Similar patients` (under `Structured record`) or choose `Similar patients` in their patient record navigation list to inspect `Outcomes in this group` (counts by clinician rating and top 8 decision tags among matched patients) and `Outcome of this patient`.
2. In `Outcome of this patient`, inspect the clinician rating, decision tags, factors, hindsight note, computed composite score, and any populated sub-scores (omitted when unsupported by data).
3. If your account has outcome assessment permission, click `Assess outcome` (or `Revise` if already assessed) to record or update the clinician rating (`Excellent`, `Good`, `Mixed`, `Poor`, or `Failure`), factors, decision tags, and hindsight notes.

## Data

Stored in `clinical.outcome_trajectories` (`OutcomeTrajectory`, `CALCULATION_VERSION = 'confirmed-assessments-v2'`):

| Field group | Columns | Notes |
|---|---|---|
| Computed sub-scores | `tumor_response_score`, `treatment_tolerance_score`, `lab_trajectory_score`, `disease_stability_score`, `care_intensity_score`, `composite_score` | Each `decimal(5,4)` in `[0, 1]` or `null` when unsupported by data; hidden as `null` on read unless `calculation_version = 'confirmed-assessments-v2'` and `computed_at` is non-null. |
| Clinician assessment | `clinician_rating` (`excellent`, `good`, `mixed`, `poor`, `failure`), `clinician_factors` (max 5,000 chars), `decision_tags` (array of strings max 50 chars each), `hindsight_note` (max 5,000 chars), `assessed_by`, `assessed_at` | Saved independently of computed sub-scores via `PUT /api/fingerprint/patients/{id}/outcome/assess`. |

## Method

### Five sub-score formulas (`ai/app/services/outcome_computer.py`)

Any sub-score lacking valid supporting rows returns `None` and is omitted from the composite rather than defaulted to a neutral number:

```text
1. tumor_response (weight 0.30):
   Select clinical.imaging_response_assessments where
     is_confirmed = true AND assessed_by IS NOT NULL AND source_type = 'manual'
     AND lower(trim(criteria_type)) in {'recist', 'recist 1.1', 'recist1.1'}.
   Map category: CR -> 1.0, PR -> 0.75, SD -> 0.5, PD -> 0.0 (ignore NE and others).
   Score = max(mapped scores), or null if none.

2. treatment_tolerance (weight 0.20):
   From clinical.drug_eras with era_start <= era_end:
     ratio_i = min((era_end - era_start).days / 180.0, 1.0)
   Score = round(mean(ratio_i), 4), or null if no valid closed drug eras.

3. lab_trajectory (weight 0.20):
   Take the 20 most recent clinical.measurements with non-null value_numeric
   (ordered by measured_at DESC NULLS LAST).
   Among those having both reference_range_low and reference_range_high:
     Score = round(count(low <= value <= high) / count_with_ranges, 4), or null if 0.

4. disease_stability (weight 0.15):
   Group clinical.conditions by status (total = all rows, active = status 'active',
   resolved = status 'resolved'):
     Score = round((resolved + 0.5 * (total - active - resolved)) / total, 4), or null if total = 0.

5. care_intensity (weight 0.15):
   Count clinical.visits with visit_type in {'emergency', 'inpatient', 'outpatient'}.
   If emergency + inpatient + outpatient = 0 -> null.
   intensity = 3 * emergency + 2 * inpatient + 0.5 * outpatient
   Score = round(1.0 - min(intensity / 10.0, 1.0), 4)

Composite score (over non-null sub-scores A):
  W = sum_{k in A} weight_k
  composite = round(sum_{k in A} score_k * (weight_k / W), 4)
```

### Worked example

Suppose a patient has a confirmed manual RECIST `PR` (`0.75`), one 120-day drug era (`120 / 180 = 0.6667`), 8 of 10 recent labs in range (`0.80`), 1 resolved and 1 active condition (`0.50`), and no weighted visits (`care_intensity = null`):

```text
Available weights sum: W = 0.30 + 0.20 + 0.20 + 0.15 = 0.85

Weighted composite:
  (0.75 * 0.30 + 0.6667 * 0.20 + 0.80 * 0.20 + 0.50 * 0.15) / 0.85
  = (0.2250 + 0.13334 + 0.1600 + 0.0750) / 0.85
  = 0.59334 / 0.85 = 0.6980
```

## Interpretation

- `tumor_response` intentionally ignores unconfirmed or auto-computed response assessments (`source_type = 'computed'`), accepting only clinician-confirmed manual RECIST assessments (`is_confirmed = true`, `assessed_by IS NOT NULL`, `source_type = 'manual'`).
- A composite score computed from only one or two available sub-scores is renormalized to `[0, 1]` and is not directly comparable to a five-sub-score composite; always inspect the individual `sub_scores` map alongside `composite_score`.
- Rows persisted under older calculation versions (where `calculation_version != 'confirmed-assessments-v2'`) return `null` for `composite_score` and all `sub_scores` on read (`OutcomeTrajectory::currentCalculation()`).

## Limits

- Sub-score formulas are simple heuristics (for example, `treatment_tolerance` treats a 180-day drug era as `1.0` without distinguishing planned short-course therapy from toxicity discontinuation, and `care_intensity` counts lifetime visit totals without dividing by follow-up duration).
- `OutcomeService::computeTrajectory` has no dedicated public Laravel API route; Laravel exposes reading (`GET /api/fingerprint/patients/{id}/outcome`) and clinician assessment (`PUT /api/fingerprint/patients/{id}/outcome/assess`), while computed trajectories are populated internally or via seeders/commands calling `OutcomeService::computeTrajectory`.
- `outcome_computer.py` always applies fixed `OUTCOME_WEIGHTS` (`0.30, 0.20, 0.20, 0.15, 0.15`) rather than reading `fusion_weight_configs.outcome_weights`, and the imaging sub-score maps stored RECIST 1.1 categories [1] to fixed numeric weights (`CR = 1.0`, `PR = 0.75`, `SD = 0.50`, `PD = 0.0`) that are Aurora heuristics rather than published RECIST numeric scores.

## Access and audit

- `GET /api/fingerprint/patients/{id}/outcome`: requires `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300/min), `permission:fingerprint.view`, and `audit.phi:fingerprint` (`phi.access`).
- `PUT /api/fingerprint/patients/{id}/outcome/assess`: additionally requires `permission:fingerprint.assess` and logs `phi.write`.

Related capabilities: [Patient fingerprint](/handbook/patient-fingerprint), [Similar patient search](/handbook/similar-patient-search), [Response assessment](/handbook/response-assessment).

## References

1. Eisenhauer EA, Therasse P, Bogaerts J, Schwartz LH, Sargent D, Ford R, et al. New response evaluation criteria in solid tumours: Revised RECIST guideline (version 1.1). *European Journal of Cancer*. 2009;45(2):228-247. doi:10.1016/j.ejca.2008.10.026 (PMID: 19097774).

## Implementation sources

- `ai/app/services/outcome_computer.py` (`OUTCOME_WEIGHTS`, `RECIST_SCORES`, `compute_outcome`, `_tumor_response`, `_treatment_tolerance`, `_lab_trajectory`, `_disease_stability`, `_care_intensity`)
- `backend/app/Services/OutcomeService.php` (`computeTrajectory`, `saveAssessment`, `getTrajectory`)
- `backend/app/Models/Clinical/OutcomeTrajectory.php` (`CALCULATION_VERSION`, `currentCalculation`, `currentComposite`, `getSubScoresAttribute`)
- `backend/app/Http/Controllers/FingerprintController.php` (`showOutcome`, `assessOutcome`)
- `backend/routes/api.php` (Fingerprint route group)
- `frontend/src/features/fingerprint/components/PatientOutcomePanel.tsx` (`PatientOutcomePanel`)
- `frontend/src/features/fingerprint/components/OutcomeSidebar.tsx` (`OutcomeSidebar`, `countTags`)
- `frontend/src/features/fingerprint/components/OutcomeAssessmentModal.tsx` (`OutcomeAssessmentModal`)
