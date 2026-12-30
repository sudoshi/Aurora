---
id: volumetrics-and-segmentation
title: Volumetrics and segmentation
section: Imaging
order: 430
route: /imaging
status: limited
summary: Normalizes recorded lesion volumes and diameters to standard units without geometric estimation and exposes a clearly flagged mock segmentation endpoint.
---

## Purpose

Volumetrics and segmentation cover two distinct imaging utilities in Aurora: deterministic unit normalization of already-recorded lesion or organ measurements (`compute_volume` / `ai-extract`), and an experimental mock segmentation endpoint (`run_segmentation`) retained for workflow prototyping. Neither performs real Digital Imaging and Communications in Medicine (DICOM) pixel segmentation under Quantitative Imaging Biomarkers Alliance (QIBA) metrology standards [1] or estimates tumor volume from RECIST linear diameters [2].

## Using it

1. Open a study with clinician-recorded measurements from `Imaging` (`Medical imaging`) and select the `Measurements` tab.
2. Under `Work out a volume`, choose `Tumor volume` or `Organ volume` and click `Extract measurements` to normalize recorded volumes to cubic centimeters (`cm3`) and matching diameters to millimeters (`mm`).
3. Verify that normalized copies appear in `Recorded values` with the `AI / computed` badge and never replace the original clinician measurements or enter RECIST target totals.
4. Open the `Segmentations` tab on the study page to inspect stored segmentation metadata; remember that no live pixel segmentation model is connected, and any segmentation preview output is simulated placeholder data.

## Data

| Endpoint | Inputs | Provenance flags |
|---|---|---|
| `POST /api/imaging/studies/{id}/ai-extract` -> FastAPI `POST /api/ai/imaging/volume` | `study_id`, `measurement_type` (`tumor_volume` or `organ_volume`) | `data_source = 'computed_from_measurements'`, `verified = false`, `requires_review = true`. Upserts normalized copies into `clinical.imaging_measurements` with `source_type = 'ai_extraction'`, `target_lesion = false`. |
| `POST /api/ai/imaging/segment` (proxied) | `study_id`, `body_site` (1 to 100 chars), optional `algorithm` (default `TotalSegmentator-v2`) | `data_source = 'mock_model'`, `mock = true`, `computed = false`, `verified = false`, plus `SEGMENTATION_DISCLAIMER`. Does not write to `clinical.imaging_segmentations`. |

## Method

### Deterministic measurement normalization (`ai/app/services/volumetric_service.py`)

`compute_volume` reads non-AI measurements (`source_type != 'ai_extraction'`) for `study_id`, converts recognized units, and refuses to guess when records are ambiguous:

```text
Unit conversion scales:
  Volumes (to cm3):  cm3 -> 1.0,  cm³ -> 1.0,  ml -> 1.0,  mm3 -> 0.001,  mm³ -> 0.001
  Lengths (to mm):   mm  -> 1.0,  cm  -> 10.0

Evaluation order:
  1. For organ_volume:  inspect only [organ_volume].
     For tumor_volume:  inspect [tumor_volume, longest_diameter, perpendicular_diameter] in order.
  2. Filter rows with finite value >= 0 and supported unit; strip generic words
     (tumor/tumour, organ, volume, longest, perpendicular, perp, diameter, target,
     enhancing, lesion) from measurement_name to derive subject label.
  3. The FIRST kind with >= 1 valid reading sets the anchor (subject and latest date):
     - Reject (report 0 values) if readings span multiple lesions/organs, mix dated and
       undated rows, or have multiple distinct values on the latest date.
  4. Subsequent diameter kinds (for tumor_volume) are included ONLY if they match the
     anchor's exact date and subject (same target_lesion_number + non-conflicting
     site/side, or identical (label, site, side)).
  5. Volumes are NEVER computed from diameters (no ellipsoid approximation).
```

Laravel (`ImagingMeasurementService::aiExtractMeasurements`) verifies `study_id`, `measurement_type`, `data_source = 'computed_from_measurements'`, `verified = false`, `measurement_count`, and finite non-negative numbers before upserting `ai-volume`, `ai-longest-diameter`, and `ai-perpendicular-diameter` rows.

### Mock segmentation (`ai/app/services/segmentation_service.py`)

`run_segmentation` looks up `lower(trim(body_site))` in a hardcoded 4-site dictionary (`chest`: 6 structures; `abdomen`: 6 structures; `head`: 5 structures; `pelvis`: 4 structures; any other site falls back to 2 default structures: `Soft Tissue` 500.0 `cm3`, `Bone` 250.0 `cm3`) and optionally asks the configured language model via `call_ollama` for a short JSON summary (`ai_status = 'ok'`, falling back to canned text with `ai_status = 'degraded'` if unavailable).

### Worked example

Running `ai/app/services/volumetric_service.py::compute_volume` on two test cases for `study_id = 100`, `measurement_type = 'tumor_volume'`:

```text
Case 1 (single lesion #1, liver right, 2026-02-01):
  tumor_volume           = 12500.0 mm3  -> 12500.0 * 0.001 = 12.5 cm3
  longest_diameter       = 3.4 cm       -> 3.4 * 10.0      = 34.0 mm
  perpendicular_diameter = 21.0 mm      -> 21.0 * 1.0      = 21.0 mm
  Output: volume_cm3 = 12.5, longest_diameter_mm = 34.0,
          perpendicular_diameter_mm = 21.0, measurement_count = 3

Case 2 (two distinct target lesions #1 liver and #2 lung on 2026-02-01):
  Output: volume_cm3 = null, longest_diameter_mm = null,
          perpendicular_diameter_mm = null, measurement_count = 0
          interpretation = "No values reported. The records describe more than one
                            lesion or organ. No image segmentation was performed."
```

## Interpretation

A `measurement_count` of `1` to `3` from `compute_volume` reports how many normalized scalar values were returned (volume, longest diameter, perpendicular diameter), not how many database rows were read. A zero-value response with `"No values reported."` indicates multi-lesion or multi-date ambiguity that requires clinician review of the raw measurements.

All outputs from `/api/ai/imaging/segment` are synthetic lookup constants unrelated to the study's actual images.

## Limits

- **No pixel-based volumetric or segmentation model is connected.** Real segmentation models (such as TotalSegmentator or nnU-Net) and QIBA quantitative imaging repeatability validation [1] are not executed; `run_segmentation` always returns hardcoded `BODY_SITE_STRUCTURES` constants (`mock = true`).
- `compute_volume` reports values for a single unambiguous lesion or organ per study; multi-lesion studies return Hypertext Transfer Protocol (HTTP) status 422 rather than aggregating or picking an arbitrary lesion.
- Normalized rows written by `aiExtractMeasurements` are intentionally marked `target_lesion = false` and `source_type = 'ai_extraction'` so they never participate in computed RECIST 1.1 [2] response assessments.

## Access and audit

- `POST /api/imaging/studies/{id}/ai-extract` requires `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), and `audit.phi:imaging` (`phi.write`).
- Proxied FastAPI endpoints `POST /api/ai/imaging/volume` and `POST /api/ai/imaging/segment` require `auth:sanctum`, `RequireAssignedAccount`, `throttle:30,1` (30 requests per minute), and `audit.phi:ai` (`phi.write`).

Related capabilities: [Lesion measurements](/handbook/lesion-measurements), [Imaging studies](/handbook/imaging-studies), [Response assessment](/handbook/response-assessment).

## References

1. Sullivan DC, Obuchowski NA, Kessler LG, Raunig DL, Gatsonis C, Huang EP, et al. Metrology standards for quantitative imaging biomarkers. *Radiology*. 2015;277(3):813-825. doi:10.1148/radiol.2015142202 (PMID: 26267831).
2. Eisenhauer EA, Therasse P, Bogaerts J, Schwartz LH, Sargent D, Ford R, et al. New response evaluation criteria in solid tumours: Revised RECIST guideline (version 1.1). *European Journal of Cancer*. 2009;45(2):228-247. doi:10.1016/j.ejca.2008.10.026 (PMID: 19097774).

## Implementation sources

- `ai/app/services/volumetric_service.py` (`VOLUMES`, `LENGTHS`, `compute_volume`, `_readings`, `_select`, `_same_subject`)
- `ai/app/services/segmentation_service.py` (`BODY_SITE_STRUCTURES`, `DEFAULT_STRUCTURES`, `run_segmentation`)
- `ai/app/routers/imaging.py` (`segment_study`, `compute_volume_endpoint`, `SEGMENTATION_DISCLAIMER`, `VOLUME_DISCLAIMER`)
- `backend/app/Services/Imaging/ImagingMeasurementService.php` (`aiExtractMeasurements`)
- `backend/routes/api.php` (Imaging and AI proxy route groups)
- `frontend/src/features/imaging/components/MeasurementPanel.tsx` (`MeasurementPanel`)
- `frontend/src/features/imaging/pages/ImagingStudyPage.tsx` (`ImagingStudyPage`)
