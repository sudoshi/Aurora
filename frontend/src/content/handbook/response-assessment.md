---
id: response-assessment
title: Response assessment
section: Imaging
order: 420
route: /imaging
status: limited
summary: Compares paired target-lesion diameters across studies using RECIST 1.1 target-sum thresholds (progression from nadir) and stores manual assessments.
---

## Purpose

Response assessment evaluates longitudinal change in measurable target lesions across two imaging studies for a single patient. It provides a deterministic, research-only calculation of Response Evaluation Criteria in Solid Tumors (RECIST) version 1.1 target-lesion sum thresholds relative to a baseline study and to the smallest earlier sum, the nadir [1], alongside storage for clinician-entered assessments under any criteria name.

The computed assessment does not substitute for a full RECIST 1.1 evaluation. It compares paired target-lesion diameters only and reports not evaluable (`NE`) without numeric totals whenever the recorded measurements cannot support a valid comparison.

## Using it

1. Open `Imaging` (`Medical imaging`) and select `Patient history`, or choose `Imaging` in a patient record's navigation list.
2. Scroll to `Treatment response`.
3. Choose a measured follow-up study in `Current study`, keep `Baseline` set to `First study with target lesions` (or pick another measured study for saved computations), and keep `Criteria` on `Automatic (RECIST 1.1)` or `RECIST 1.1`.
4. Click `Compute and save` to store an unconfirmed computed comparison, or click `Preview` (available when `Baseline` is `First study with target lesions`) to evaluate without saving.
5. To enter a clinician assessment manually (including non-RECIST criteria), click `Record an assessment`.
6. Review stored rows in the assessment history table (`Assessed`, `Response`, `Criteria`, `Compared`, `Baseline`, `Current`, `Change`, `Status`), clicking `Show N older` when more than 6 assessments exist.

## Data

### Inputs

| Table or request | Fields used | Constraints and units |
|---|---|---|
| `clinical.imaging_studies` | `id`, `patient_id`, `study_date`, `modality`, `body_part` | Studies belong to the requested patient. Both baseline and current studies must have a non-null `study_date` for computed comparison. |
| `clinical.imaging_measurements` | `id`, `imaging_study_id`, `measurement_type`, `measurement_name`, `target_lesion`, `target_lesion_number`, `value_numeric`, `unit`, `body_site`, `laterality`, `source_type`, `measured_at` | Computed comparisons use only rows with `target_lesion = true`, `source_type != 'ai_extraction'`, `measurement_type != 'perpendicular_diameter'`, and `unit = 'mm'` (millimeters). |
| Compute request (`POST /api/imaging/patients/{personId}/compute-response`) | `current_study_id` (required integer), `baseline_study_id` (optional integer), `criteria_type` (optional string, max 50 characters) | Omitting `baseline_study_id` selects the patient's earliest study that has target lesions. |
| Preview request (`POST /api/imaging/patients/{personId}/assess-preview`) | `current_study_id` (required integer), `criteria_type` (optional string, max 50 characters) | Compares against the patient's earliest study that has target lesions, without writing to the database. |
| Manual request (`POST /api/imaging/patients/{personId}/response-assessments`) | `criteria_type` (max 50), `assessment_date`, `baseline_study_id`, `current_study_id`, `response_category` (max 10), optional `body_site`, `baseline_value`, `nadir_value`, `current_value`, `percent_change_from_baseline`, `percent_change_from_nadir`, `rationale` (max 2,000), `is_confirmed` (boolean, default `false`) | Stores clinician-entered assessments with `source_type = 'manual'`. |
| Proxied artificial intelligence (AI) rule endpoint (`POST /api/ai/imaging/response`) | `patient_id`, `baseline_study_id`, `current_study_id`, `criteria` (`recist`, `lugano`, `deauville`, or `rano`) | Rule-based service in FastAPI; never invokes a language model (`ai_analysis = null`). |

### Outputs

Stored rows live in `clinical.imaging_response_assessments`:

| Column | Type | Notes |
|---|---|---|
| `criteria_type` | `string(50)` | Normalized to `recist` for computed RECIST records; free text up to 50 characters for manual records. |
| `assessment_date` | `date` | Current date when computed; supplied date when manual. |
| `calculation_version` | `string(32)`, nullable | Set to `paired-targets-nadir-v3` on computed rows; `null` on manual rows. |
| `baseline_study_id`, `current_study_id` | foreign keys | Reference `clinical.imaging_studies`. |
| `baseline_value`, `nadir_value`, `current_value` | `decimal(18, 6)`, nullable | Target-lesion sums in mm. For computed rows `nadir_value` is the smallest comparable sum from baseline up to, but not including, the current study. |
| `percent_change_from_baseline`, `percent_change_from_nadir` | `decimal(10, 4)`, nullable | Percent change. `percent_change_from_nadir` is `null` when the nadir is zero. |
| `response_category` | `string(10)` | One of `CR`, `PR`, `SD`, `PD`, or `NE` for computed rows. |
| `rationale` | `text`, nullable | Server explanation of the category or reason for `NE`. |
| `assessed_by` | foreign key, nullable | Authenticated user identifier (`app.users`) who triggered creation. |
| `is_confirmed` | `boolean` | Always `false` for computed rows; defaults to `false` for manual rows. |
| `source_type`, `source_id` | `string`, nullable | `computed` (with `source_id = "baseline:<id>;current:<id>"`) or `manual`. |

## Method

The primary calculation runs in `ImagingResponseAssessmentService` (`VERSION = 'paired-targets-nadir-v3'`). A two-study implementation with the same pairing rules runs in `ai/app/services/response_assessment.py` for the proxied `/api/ai/imaging/response` endpoint. It receives only two studies, so it measures progression from baseline and does not know the nadir.

### Step 1: Criteria and study selection

1. `criteria_type` is lowercased and whitespace-collapsed. In Laravel, empty values and `auto` map to `recist`. Any value other than `recist` returns `NE` with rationale `"Not evaluable: only RECIST can be calculated."`
2. Study chronology is ordered by `study_date ASC NULLS LAST, id ASC`.
3. In `computeResponse`, an explicit `baseline_study_id` is never swapped for another study (returning Hypertext Transfer Protocol (HTTP) status 404 if absent for that patient). If omitted, the earliest study with target lesions is selected (the earliest study when none has them). If `baseline_study_id = current_study_id`, `computeResponse` returns HTTP 422 (`assessPreview` returns `NE`). The FastAPI `/api/ai/imaging/response` endpoint also returns HTTP 422 when `baseline_study_id = current_study_id` or when either study has no non-AI measurements for the patient.
4. Both `baseline.study_date` and `current.study_date` must be present and satisfy `current.study_date > baseline.study_date` (strictly later calendar date); otherwise the result is `NE`.

### Step 2: Target lesion filtering and pairing

1. From each study, retain measurements with `target_lesion = true` and `source_type != 'ai_extraction'`. Measurements generated by AI extraction are excluded.
2. If either study has zero retained target lesions, return `NE`.
3. Assign each target lesion a pairing key after lowercasing and collapsing whitespace in all text fields:

```text
Symbols:
  m = target-lesion measurement record
  t = normalize(m.measurement_type)
  n = normalize(m.measurement_name)
  s = normalize(m.body_site)
  l = normalize(m.laterality)

Pairing key:
  key(m) = "number:" + m.target_lesion_number
             if m.target_lesion_number is not null
           "label:" + [t, ("" if n = t else n), s, l]
             otherwise
```

4. If any two target lesions within the same study produce the same key, return `NE`.
5. If the key sets of the baseline study and current study do not match exactly, return `NE`.
6. For each paired key, if both studies record a non-empty `body_site` and the two normalized values differ, or both record a non-empty `laterality` and the two normalized values differ, return `NE`.

### Step 3: Diameter validation and exact summation

Every paired target lesion must satisfy all of the following conditions; any violation returns `NE` with all numeric fields set to `null`:

- `normalize(unit) = 'mm'`
- `normalize(measurement_type) != 'perpendicular_diameter'`
- `value_numeric` is finite and `>= 0`
- In Laravel: `value_numeric <= 100,000 mm` (`MAX_MM = 100_000`)

In Laravel, each diameter is converted to integer millionths of a millimeter (`UNITS_PER_MM = 1,000,000`) via `round(value * 1_000_000)` before summation so threshold comparisons use exact integer arithmetic. In the FastAPI service, diameters are parsed from text into `Decimal` values and summed exactly with no 100,000 mm upper bound. If the baseline sum is zero (`B = 0`), the comparison returns `NE`.

### Step 4: RECIST 1.1 classification from baseline and nadir

```text
Symbols:
  B = sum of paired target-lesion diameters in the baseline study (mm)
  C = sum of paired target-lesion diameters in the current study (mm)
  N = nadir: the smallest of B and the sums of all studies dated strictly between
      baseline and current whose target lesions pair with the baseline lesions (mm)
  d = round(((C - B) / B) * 100, 2)   (percent change from baseline)
  e = round(((C - N) / N) * 100, 2)   (percent change from nadir; null if N = 0)

Category (evaluated in strict top-to-bottom order):
  CR  (complete response)    if C = 0
  PD  (progressive disease)  if N = 0 (target disease that had disappeared is back), or
                             if 10 * C >= 12 * N and (C - N) >= 5 mm
                                (at least 20% and >= 5 mm above the nadir)
  PR  (partial response)     if 10 * C <= 7 * B
                                (at least 30% decrease from baseline)
  SD  (stable disease)       otherwise
```

`PD` is tested before `PR`, because a sum can rise well above the nadir while still 30% below baseline. Intermediate studies whose target lesions do not pair with baseline are left out of the nadir, and the rationale states how many. Because the comparisons are evaluated in exact fixed-point integers (Laravel) or exact `Decimal` (FastAPI), boundary values such as an exact 30.00% reduction or an exact 20.00% and 5.00 mm increase are classified without binary floating-point rounding drift.

Laravel rounds `baseline_value` and `current_value` to 2 decimal places, stores `nadir_value` and `percent_change_from_nadir`, and records the rationale `"Target lesion sums compared with baseline and with the smallest earlier sum. Other lesions and new lesions are not assessed."`

### Persistence and stale-record invalidation

`computeResponse` upserts on `(patient_id, criteria_type, baseline_study_id, current_study_id, source_type = 'computed')` with `calculation_version = 'paired-targets-nadir-v3'` and `is_confirmed = false`. When a confirmed row of the current version already holds the same category and sums, it is returned unchanged; a different result replaces it as unconfirmed.

On `GET /api/imaging/patients/{personId}/response-assessments`, `storedAssessments` checks every stored row where `source_type = 'computed'`. If `calculation_version != 'paired-targets-nadir-v3'`, either study is missing, or live recomputation differs in `response_category`, `baseline_value`, `nadir_value`, `current_value`, or `percent_change_from_baseline`, the response replaces that row in memory (without mutating the database on `GET`) with `NE`, `null` numeric values, `is_confirmed = false`, `requires_recalculation = true`, and rationale `"Not evaluable: the calculation or measurements changed. Recompute this comparison."` When no stored rows exist for the patient, the endpoint falls back to transient RECIST computation across every study after the baseline (assigning negative temporary IDs `-current_study_id`).

### Worked example

Consider a patient with two numbered target lesions measured on a baseline study (`2026-01-10`) and a follow-up study (`2026-03-10`):

```text
Baseline study (2026-01-10):
  Target 1 (liver, right): 32.5 mm
  Target 2 (lung, left):   17.5 mm
  B = 32.5 + 17.5 = 50.0 mm

Follow-up study (2026-03-10):
  Target 1 (liver, right): 21.0 mm
  Target 2 (lung, left):   14.0 mm
  C = 21.0 + 14.0 = 35.0 mm

Evaluation:
  N = B = 50.0 mm                              (no study in between)
  C = 35.0 mm != 0                             (not CR)
  10 * 35.0 = 350.0 < 12 * 50.0 = 600.0        (not PD)
  10 * 35.0 = 350.0 <= 7 * 50.0 = 350.0        (exact 30.00% decrease -> PR)
  d = round(((35.0 - 50.0) / 50.0) * 100, 2) = -30.0%
  Result: response_category = PR, percent_change_from_baseline = -30.0%
```

To illustrate the 5 mm absolute progression guard, a single target lesion growing from `B = 15.0 mm` to `C = 19.0 mm` has `10 * 19.0 = 190.0 >= 12 * 15.0 = 180.0` (`+26.67%`), but `C - B = 4.0 mm < 5.0 mm`, so the category is `SD` rather than `PD`.

To illustrate the nadir, sums of `100 mm`, `50 mm`, and `80 mm` on three successive studies give `N = 50 mm` at the third study. `10 * 80 = 800 >= 12 * 50 = 600` and `80 - 50 = 30 mm >= 5 mm`, so the category is `PD` although the sum is still 20% below baseline.

## Interpretation

- **`NE` never means zero disease.** Whenever a comparison is not evaluable, `baseline_value`, `current_value`, and `percent_change_from_baseline` are `null`. The interface displays no numeric metric cards when values are absent and never coerces missing values to `0`.
- **Confirmation state depends on provenance.** The interface displays three distinct badges:
  - `Clinician confirmed`: shown only when `is_confirmed = true`, `assessed_by` is present, and `source_type != 'computed'`.
  - `Unconfirmed manual`: shown when `source_type = 'manual'` and confirmation criteria are not met.
  - `Computed · Unconfirmed`: shown for all computed assessments.
- **The nadir depends on recorded measurements.** A study between baseline and current that has no target measurements, or whose target lesions do not pair with baseline, cannot lower the nadir, so progression can still be missed when an earlier scan was not measured [1].
- **Lymph-node complete response is not modeled.** Full RECIST 1.1 permits `CR` when all pathological lymph nodes shrink to a short axis below 10 mm [1]. Because this engine requires `C = 0` for `CR`, nodal lesions with non-zero residual short axes do not yield `CR`.
- **Display rounding.** The web panel formats stored two-decimal sums and percentages to one decimal place (`.toFixed(1)`).

## Limits

- **Partial RECIST 1.1 implementation [1].** The computed engine omits non-target lesions, new lesion detection, lymph-node short-axis normalization (< 10 mm), target-lesion count limits (maximum 5 lesions total and 2 per organ), minimum baseline measurability rules (10 mm for non-nodal lesions on computed tomography (CT), 15 mm short axis for lymph nodes), and confirmatory repeat scans for `CR` and `PR`.
- **No non-RECIST automation.** Lugano, Deauville, Response Assessment in Neuro-Oncology (RANO), and CT severity criteria are not calculated; computed endpoints return `NE` for them. Those assessments must be recorded manually through the application programming interface (API).
- **Measurement type validation is permissive.** Any target lesion in `mm` whose `measurement_type` is not `perpendicular_diameter` is summed; there is no check requiring `measurement_type` to denote a longest diameter (or short axis for lymph nodes).
- **Web interface scope.** `ResponseAssessmentPanel` supports selecting an alternate `Baseline` study for `Compute and save` (`Preview` always starts from the first study with target lesions) and recording manual assessments via `Record an assessment`, while confirming an existing unconfirmed row requires creating a confirmed manual assessment or updating via the API.
- **Legacy vs. standalone read endpoints.** `GET /api/patients/{patient}/imaging/response-assessments` always runs transient RECIST computation and ignores manually saved rows in `clinical.imaging_response_assessments`. `GET /api/imaging/patients/{personId}/response-assessments` returns stored rows when any exist and falls back to transient computation only when none are stored.
- **Laravel and FastAPI differences.** FastAPI measures progression from baseline because it receives only two studies. Laravel caps each lesion at `100,000 mm` and rounds returned `baseline_value` and `current_value` to 2 decimal places; FastAPI enforces no 100,000 mm cap and returns unrounded floats from exact `Decimal` sums.

## Access and audit

All response assessment endpoints require `auth:sanctum` and `RequireAssignedAccount` (in synthetic beta, active account required and HTTP 403 returned while `must_change_password = true`). No role or permission middleware restricts access; any authenticated active clinical user may read, preview, compute, or record assessments under Aurora's open clinical workspace model.

Rate limits and audit logging (`LogPhiAccess`, writing to `app.user_audit_logs` on responses with HTTP status below 400):

| Method | Endpoint | Rate limit | Audit feature and action |
|---|---|---|---|
| `GET` | `/api/patients/{patient}/imaging/response-assessments` | `throttle:api` (300/min per user) | `imaging` (`phi.access`) |
| `GET` | `/api/imaging/patients/{personId}/response-assessments` | `throttle:api` (300/min per user) | `imaging` (`phi.access`) |
| `POST` | `/api/imaging/patients/{personId}/response-assessments` | `throttle:api` (300/min per user) | `imaging` (`phi.write`) |
| `POST` | `/api/imaging/patients/{personId}/compute-response` | `throttle:api` (300/min per user) | `imaging` (`phi.write`) |
| `POST` | `/api/imaging/patients/{personId}/assess-preview` | `throttle:api` (300/min per user) | `imaging` (`phi.write`) |
| `POST` | `/api/ai/imaging/response` | `throttle:30,1` (30/min) | `ai` (`phi.write`) |

Audit rows record `user_id`, `action`, `feature`, Internet Protocol (IP) address (`ip_address`), `user_agent` (up to 1,024 characters), timestamp, HTTP method, path, and route parameter keys without protected health information (PHI) payloads.

Related capabilities: [Imaging studies](/handbook/imaging-studies), [Lesion measurements](/handbook/lesion-measurements), [Outcome trajectories](/handbook/outcome-trajectories).

## References

1. Eisenhauer EA, Therasse P, Bogaerts J, Schwartz LH, Sargent D, Ford R, et al. New response evaluation criteria in solid tumours: Revised RECIST guideline (version 1.1). *European Journal of Cancer*. 2009;45(2):228-247. doi:10.1016/j.ejca.2008.10.026 (PMID: 19097774).

## Implementation sources

- `backend/app/Services/Imaging/ImagingResponseAssessmentService.php` (`storedAssessments`, `createManual`, `computeResponse`, `assessPreview`, `computeRecistAssessments`, `baselineOf`, `sameResult`, `compare`, `categorize`, `nadir`, `targets`, `mismatch`, `lesionKey`, `sum`)
- `backend/app/Services/Imaging/ImagingFormatter.php` (`formatResponseAssessment`)
- `backend/app/Http/Controllers/ImagingController.php` (`patientResponseAssessments`, `createResponseAssessment`, `computeResponse`, `assessPreview`, `responseAssessments`)
- `backend/app/Models/Clinical/ImagingResponseAssessment.php`
- `backend/database/migrations/2026_06_18_181500_create_imaging_response_assessments_table.php`
- `backend/database/migrations/2026_12_29_231000_version_computed_responses.php`
- `backend/database/migrations/2026_03_09_100001_create_clinical_tables.php`
- `backend/database/migrations/2026_06_19_090000_add_frontend_measurement_fields_to_imaging_measurements_table.php`
- `backend/database/migrations/2026_06_20_120000_add_source_to_imaging_measurements_table.php`
- `backend/routes/api.php` (patient imaging, standalone imaging, and AI proxy route groups)
- `backend/app/Http/Middleware/LogPhiAccess.php`
- `backend/app/Http/Middleware/RequireAssignedAccount.php`
- `backend/app/Providers/RouteServiceProvider.php`
- `ai/app/services/response_assessment.py` (`assess_response`, `_comparable_sums`, `_recist_category`, `_key`, `_length`, `_targets`)
- `ai/app/routers/imaging.py` (`response_assessment`, `_fetch_study_measurements`, `RESPONSE_DISCLAIMER`)
- `backend/app/Http/Controllers/AiProxyController.php` (`proxy`)
- `frontend/src/features/imaging/components/ResponseAssessmentPanel.tsx` (`ResponseAssessmentPanel`, `History`, `standing`)
- `frontend/src/features/imaging/components/RecordResponseDialog.tsx` (`RecordResponseDialog`)
- `frontend/src/features/imaging/components/PatientImagingHistory.tsx` (`PatientImagingHistory`)
- `frontend/src/features/imaging/api/imagingApi.ts` (`getPatientResponseAssessments`, `createResponseAssessment`, `computeResponse`, `assessPreview`)
