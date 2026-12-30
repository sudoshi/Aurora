---
id: lesion-measurements
title: Lesion measurements
section: Imaging
order: 410
route: /imaging
status: available
summary: Records, updates, deletes, and trends clinician and normalized imaging measurements per study and patient with explicit target-lesion numbering and provenance.
---

## Purpose

Lesion measurements store quantitative findings taken from imaging studies (such as target-lesion longest diameters, perpendicular diameters, tumor volumes, and standardized uptake values) with explicit provenance separating clinician-entered measurements from algorithm-computed copies. Clinician target-lesion longest-diameter measurements directly feed RECIST 1.1 [1] calculations in [Response assessment](/handbook/response-assessment).

## Using it

1. Open `Imaging` (`Medical imaging`), open a study, and select the `Measurements` tab.
2. Under `Recorded values`, click `Add measurement` (or choose a field under `Start from a template`, either `Suggested for this study` or a preset template) to enter a value, unit, body site, laterality, series link, target-lesion flag, and target-lesion number.
3. Review each row's `Source` badge (`Clinician`, `AI / computed`, or `Unspecified`), and click `Edit` or `Remove` to correct or delete an entry.
4. Use `Work out a volume` (`Tumor volume` or `Organ volume`, `Extract measurements`) to derive unit-normalized copies from existing measurements without reading image pixels.
5. Open `Patient history` in `Medical imaging` (or `Imaging` inside a patient record) and inspect `Measurements over time` to view longitudinal trends across studies.

## Data

Measurements live in `clinical.imaging_measurements`:

| Column | Type / semantics | Notes |
|---|---|---|
| `imaging_study_id`, `imaging_series_id` | Foreign keys (`imaging_studies`, nullable `imaging_series`) | Optional `series_id` is validated to belong to the same study. |
| `measurement_type`, `measurement_name` | Strings (`measurement_type` max 30 chars) | `measurement_name` defaults to `measurement_type` when omitted. |
| `target_lesion`, `target_lesion_number` | Boolean (default `false`), nullable unsigned integer | Used by RECIST response assessment to pair lesions across baseline and follow-up studies. |
| `value_numeric`, `unit` | `decimal(18, 6)`, string (max 30 chars) | Computed RECIST comparisons require `unit = 'mm'` (millimeters). |
| `body_site`, `laterality` | Nullable strings (`laterality` max 30 chars) | `ImagingFormatter` falls back to `study.body_part` when `body_site` is null. |
| `source`, `source_type`, `source_id` | Provenance columns | `createStudyMeasurement` sets `source = 'computed'` when `algorithm_name` is non-null and `'clinician'` otherwise, with `source_type = 'series'` or `'manual'`. AI normalization sets `source = 'computed'`, `source_type = 'ai_extraction'`, and `target_lesion = false`. |
| `measured_by`, `algorithm_name`, `confidence`, `measured_at` | Optional metadata | `measured_at` defaults to `now()` on create. |

## Method

### Provenance separation

- Standalone creation (`POST /api/imaging/studies/{id}/measurements`) sets `source = 'computed'` when `algorithm_name` is non-null and `'clinician'` otherwise, with `source_type = 'series'` (when `series_id` is given) or `'manual'`.
- Legacy creation (`POST /api/patients/{patient}/imaging/{study}/measurements`) sets `source = 'computed'` if `algorithm_name` or `measured_by` is provided, and `'clinician'` otherwise.
- AI normalization (`POST /api/imaging/studies/{id}/ai-extract`) always stores `source = 'computed'`, `source_type = 'ai_extraction'`, `target_lesion = false`, and `algorithm_name = 'aurora-measurement-normalization'`. Downstream RECIST calculation (`ImagingResponseAssessmentService::targets`) and volumetric normalization (`volumetric_service.py`) explicitly exclude rows with `source_type = 'ai_extraction'` so derived copies never become primary clinical evidence.

### Longitudinal trends (`measurementTrends`)

`GET /api/imaging/patients/{personId}/measurements/trends` requires `measurement_type` (returns Hypertext Transfer Protocol (HTTP) status 422 if missing), optionally filters by `body_site` (matching either `measurement.body_site` or `study.body_part`), and returns rows ordered by `measured_at ASC` with display `date = study.study_date ?? measurement.measured_at`.

## Interpretation

Numbering target lesions consistently (`target_lesion_number = 1, 2, ...`) with identical `body_site` and `laterality` across sequential studies enables unambiguous lesion pairing in [Response assessment](/handbook/response-assessment). Rows marked `source = 'computed'` or `source_type = 'ai_extraction'` are derived normalizations and require clinician verification.

## Limits

- **Measurements drawn on example scans are not saved.** On a synthetic site with the optional imaging viewer enabled, 12 synthetic studies open a public TCIA scan from a different person (`StudyImages` mounts `OhifViewer` without `studyId`), so drawings made on those example scans cannot be saved to the patient record; stored measurements and reports remain synthetic records entered or seeded separately.
- `measurementTrends` orders rows by `measured_at ASC` while returning `study.study_date` as `date`; if a measurement on an earlier study is entered at a later `measured_at` timestamp, trend ordering can differ from study chronological order.
- `DELETE /api/imaging/measurements/{id}` and `PUT /api/imaging/measurements/{id}` do not restrict edits or deletions to the original author; any authenticated clinical user may edit or remove measurements.
- Measurement entry does not enforce RECIST 1.1 [1] target-lesion measurability floors (10 mm for non-nodal CT lesions, 15 mm short axis for lymph nodes) or target-lesion caps (5 total, 2 per organ) at save time.

## Access and audit

All measurement endpoints require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), and `audit.phi:imaging` (`LogPhiAccess`: `phi.access` on `GET`, `phi.write` on `POST`/`PUT`/`DELETE`):

- `GET` / `POST /api/imaging/studies/{id}/measurements`
- `POST /api/patients/{patient}/imaging/{study}/measurements`
- `PUT` / `DELETE /api/imaging/measurements/{id}`
- `GET /api/imaging/patients/{personId}/measurements`
- `GET /api/imaging/patients/{personId}/measurements/trends`
- `POST /api/imaging/studies/{id}/ai-extract`

Related capabilities: [Imaging studies](/handbook/imaging-studies), [Response assessment](/handbook/response-assessment), [Volumetrics and segmentation](/handbook/volumetrics-and-segmentation).

## References

1. Eisenhauer EA, Therasse P, Bogaerts J, Schwartz LH, Sargent D, Ford R, et al. New response evaluation criteria in solid tumours: Revised RECIST guideline (version 1.1). *European Journal of Cancer*. 2009;45(2):228-247. doi:10.1016/j.ejca.2008.10.026 (PMID: 19097774).

## Implementation sources

- `backend/app/Services/Imaging/ImagingMeasurementService.php` (`studyMeasurements`, `createStudyMeasurement`, `updateMeasurement`, `patientMeasurements`, `measurementTrends`, `aiExtractMeasurements`, `storeLegacyMeasurement`)
- `backend/app/Services/Imaging/ImagingFormatter.php` (`formatMeasurement`)
- `backend/app/Http/Controllers/ImagingController.php`
- `backend/database/migrations/2026_03_09_100001_create_clinical_tables.php`
- `backend/database/migrations/2026_06_19_090000_add_frontend_measurement_fields_to_imaging_measurements_table.php`
- `backend/database/migrations/2026_06_20_120000_add_source_to_imaging_measurements_table.php`
- `backend/routes/api.php` (Imaging route groups)
- `frontend/src/features/imaging/components/MeasurementPanel.tsx` (`MeasurementPanel`, `SourceBadge`, `Templates`)
- `frontend/src/features/imaging/components/MeasurementTrends.tsx` (`MeasurementTrends`)
- `frontend/src/features/imaging/components/StudyImages.tsx` (`StudyImages`, `ExampleScanNotice`)
