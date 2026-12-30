---
id: imaging-criteria-and-population
title: Imaging criteria and population
section: Imaging
order: 440
route: /imaging
status: available
summary: Stores reusable imaging cohort criteria definitions and computes population-level study counts by modality, body part, and top imaging features.
---

## Purpose

Imaging criteria and population analytics let researchers save reusable imaging selection definitions (such as modality, feature, or response-framework criteria referencing RECIST 1.1 [1], Lugano [2], or RANO [3]) and view aggregate counts of imaging studies, unique patients, body parts examined, and top extracted features across Aurora's imaging store. Unlike automated Lugano [2] or RANO [3] response engines, saved criteria definitions store JSON specifications for cohort selection and are not executed as automated response calculators.

## Using it

1. Open `Imaging` (`Medical imaging`) from the `Evidence` group in the left sidebar.
2. Select the `Population` tab to inspect total studies, total patients with imaging, modality breakdown, body-part breakdown, and top 10 imaging features, optionally filtering by modality.
3. Select the `Imaging criteria` tab to create a `New criterion` using `Builder` or `JSON` (private to you unless `Share with everyone in this workspace` is ticked), review `Saved criteria`, or `Delete` criteria you authored (or any criterion if you are an administrator).
4. Select the `AI features` tab to browse extracted study-level imaging features across the workspace.

## Data

### Imaging criteria (`clinical.imaging_criteria`)

| Field | Constraints | Notes |
|---|---|---|
| `name` | Required string, max 255 characters | Display name of the criterion. |
| `criteria_type` | Required string, max 50 characters | Filterable via `GET /api/imaging/criteria?type=<type>`. |
| `criteria_definition` | Required JSON array/object | Structured criterion definition stored as JSON. |
| `description` | Optional nullable string, max 1,000 characters | Human-readable notes (can be omitted or `null`). |
| `is_shared` | Optional boolean | Scoped by `SharedByAuthor`: private to `created_by` until `is_shared = true`; administrators see all criteria. |
| `created_by` | User identifier | Set to the authenticated user on creation; only the author or an administrator may delete. |

### Population analytics output (`GET /api/imaging/analytics/population`)

Accepts an optional `modality` query string and aggregates over `clinical.imaging_studies` and `clinical.imaging_features`:

| Output key | Computation |
|---|---|
| `total_studies` | `count(*)` on `clinical.imaging_studies` (filtered by `modality` if given). |
| `total_patients` | `count(distinct patient_id)` on `clinical.imaging_studies`. |
| `by_modality` / `modality_distribution` | Grouped by non-null `modality`, returning study count `n` and `unique_persons`, ordered by `n DESC`. |
| `by_body_part` / `body_part_distribution` | Grouped by non-null `body_part`, returning `n`, ordered by `n DESC`. |
| `top_features` | Top 10 `(feature_name, feature_type)` pairs in `clinical.imaging_features` ordered by `n DESC`. |
| `temporal_distribution` | Always an empty array `[]`. |

## Method

`ImagingAnalyticsService::population` executes direct SQL `GROUP BY` aggregations across all rows in `clinical.imaging_studies` (including both curated roster patients and any bulk The Cancer Imaging Archive (TCIA) studies present in `clinical.imaging_studies`). No cohort-evaluation engine executes `criteria_definition` dynamically on the backend; `criteria` endpoints provide CRUD storage for criteria definitions.

## Interpretation

Population study and patient counts include every row in `clinical.imaging_studies` regardless of whether the patient appears on the curated patient roster (`scopeRosterVisible` is not applied). Top features include unreviewed AI-extracted features (`requires_review = true`) alongside any other rows in `clinical.imaging_features`.

## Limits

- `temporal_distribution` is hardcoded to `[]` (no study-date time-series histogram is computed).
- Saved `clinical.imaging_criteria` definitions are stored as JSON metadata only; no server endpoint evaluates a saved criterion to return matching patients or studies, and no `PUT` update endpoint exists for imaging criteria (revisions require creating a new criterion and deleting the old one).

## Access and audit

All endpoints require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), and `audit.phi:imaging` (`LogPhiAccess`). Saved imaging criteria enforce `SharedByAuthor`: a criterion is private to its author (`created_by`) until `is_shared = true`, `admin` and `super-admin` see all criteria, and only the author or an administrator can delete a criterion (`DELETE /api/imaging/criteria/{id}` returns HTTP 403 for non-authors on shared criteria and HTTP 404 on private criteria owned by others):

| Method | Endpoint | Audit action |
|---|---|---|
| `GET` | `/api/imaging/criteria` | `phi.access` |
| `POST` | `/api/imaging/criteria` | `phi.write` |
| `DELETE` | `/api/imaging/criteria/{id}` | `phi.write` |
| `GET` | `/api/imaging/analytics/population` | `phi.access` |

Related capabilities: [Imaging studies](/handbook/imaging-studies), [Volumetrics and segmentation](/handbook/volumetrics-and-segmentation), [Genomic cohort analysis](/handbook/genomic-cohort-analysis).

## References

1. Eisenhauer EA, Therasse P, Bogaerts J, Schwartz LH, Sargent D, Ford R, et al. New response evaluation criteria in solid tumours: Revised RECIST guideline (version 1.1). *European Journal of Cancer*. 2009;45(2):228-247. doi:10.1016/j.ejca.2008.10.026 (PMID: 19097774).
2. Cheson BD, Fisher RI, Barrington SF, Cavalli F, Schwartz LH, Zucca E, Lister TA. Recommendations for initial evaluation, staging, and response assessment of Hodgkin and non-Hodgkin lymphoma: the Lugano classification. *Journal of Clinical Oncology*. 2014;32(27):3059-3068. doi:10.1200/JCO.2013.54.8800 (PMID: 25113753).
3. Wen PY, Macdonald DR, Reardon DA, Cloughesy TF, et al. Updated response assessment criteria for high-grade gliomas: response assessment in neuro-oncology working group. *Journal of Clinical Oncology*. 2010. doi:10.1200/JCO.2009.26.3541 (PMID: 20231676).

## Implementation sources

- `backend/app/Services/Imaging/ImagingAnalyticsService.php` (`population`)
- `backend/app/Models/Concerns/SharedByAuthor.php` (`scopeVisibleTo`, `isEditableBy`), `backend/app/Models/Clinical/ImagingCriteria.php`
- `backend/app/Http/Controllers/ImagingController.php` (`criteriaIndex`, `criteriaStore`, `criteriaDestroy`, `populationAnalytics`)
- `backend/database/migrations/2026_06_18_180000_create_imaging_criteria_table.php`
- `backend/routes/api.php` (Imaging route group)
- `frontend/src/features/imaging/pages/ImagingPage.tsx` (`ImagingPage`)
- `frontend/src/features/imaging/components/ImagingCriteriaTab.tsx` (`ImagingCriteriaTab`)
- `frontend/src/features/imaging/components/ImagingAnalyticsTab.tsx` (`ImagingAnalyticsTab`)
- `frontend/src/features/imaging/components/ImagingFeaturesTab.tsx` (`ImagingFeaturesTab`)
