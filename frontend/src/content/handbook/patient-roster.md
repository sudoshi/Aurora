---
id: patient-roster
title: Patient roster
section: Patient record
order: 100
route: /profiles
status: available
summary: Lists curated patients with derived clinical categories, primary conditions, record counts, monthly activity, open flags, tasks, and manual patient creation.
---

## Purpose

The patient roster provides a searchable directory of patients in Aurora's curated workspace, along with per-domain record counts, monthly event activity, linked case status, open flags, and pending tasks. It also supports manual creation of new patient records when no external electronic health record adapter is feeding data.

## Using it

1. Open `Patients` from the `Work` group in the left sidebar.
2. Search by name, medical record number (MRN), primary condition, or case title using `Search patients`, and combine filters for `Category`, `Record type`, `With a case`, and `Flagged`.
3. Sort the roster by `Name`, `Latest activity`, `Most records`, or `Oldest`, or jump back into any of your 6 most recently viewed charts via the `Recent` bar.
4. Inspect each row's `Patient`, `Age, sex`, `Leading problem`, three-year `Record` activity strip (with all older entries collected in the first column), total `Entries` and open flag badge, and linked `Case` status.
5. Select any patient row to open their record on `Summary`, or click `Add patient` to create a manual patient record.

## Data

### Inputs and tables

| Table | Purpose | Key columns |
|---|---|---|
| `clinical.patients` | Core patient demographics | `id`, `mrn` (unique), `first_name`, `last_name`, `date_of_birth`, `deceased_at`, `sex`, `race`, `ethnicity`, `institution_id`, `source_id`, `source_type` |
| `clinical.conditions` | Primary condition and category derivation | `patient_id`, `concept_name`, `status`, `severity`, `onset_date` |
| `clinical.medications`, `clinical.procedures`, `clinical.measurements`, `clinical.observations`, `clinical.visits`, `clinical.clinical_notes`, `clinical.imaging_studies`, `clinical.genomic_variants` | Record counts and monthly activity aggregation (`YYYY-MM`) | `patient_id` and each table's primary date column (`null` for `genomic_variants`) |
| `app.cases`, `app.patient_flags`, `app.patient_tasks` | Latest accessible case, unresolved flag count, and open task count | `patient_id`, `status`, `resolved_at` |

### Endpoints

- `GET /api/workspace/patients`: returns the full curated roster with `primary_condition`, latest accessible `case`, `open_flags`, `open_tasks`, `counts` across 9 lanes, and `activity` counts grouped by `YYYY-MM` (`Cache-Control: private, no-store`).
- `GET /api/patients`: paginated roster (`per_page` clamped to `1`..`100`, default `50`) ordered by `last_name ASC, first_name ASC`.
- `GET /api/patients/search?q=<query>&limit=<n>`: adapter-backed patient search (`q` length `1`..`255`, `limit` `1`..`100`, default `20`).
- `POST /api/patients`: creates a manual patient row (requires unique `mrn` max 100 characters, `first_name` max 255, `last_name` max 255).

## Method

### Roster visibility filter

`ClinicalPatient::scopeRosterVisible` excludes rows where `source_type = 'tcia'` while keeping all other source types and `source_type IS NULL`. Bulk imaging-only patients imported from The Cancer Imaging Archive (TCIA) remain addressable by identifier in imaging views but do not appear in the roster.

### Primary condition selection

`WorkspaceOverviewService::primaryCondition` chooses the patient's first condition (ordered by `id ASC`) with `status = 'active'`, falling back to the first recorded condition of any status if none is active, or `null` if no conditions exist.

### Clinical category derivation

`ClinicalPatient::getCategoryAttribute` concatenates all `concept_name` values for the patient, lowercases the text, and tests three keyword lists in strict precedence order:

```text
Symbols:
  T = lowercase concatenation of all patient condition concept_name strings

Precedence order:
  1. oncology        if T contains any of:
                       carcinoma, adenocarcinoma, lymphoma, leukemia, melanoma,
                       sarcoma, myeloma, tumor, tumour, neoplasm, metastasis,
                       metastases, metastatic, cancer, oncolog, chemo,
                       mastectomy, lumpectomy
  2. rare_disease    else if T contains any of:
                       hereditary, von hippel, tuberous sclerosis, erdheim,
                       vexas, apeced, autoimmune polyendocrine, amyloidosis,
                       telangiectasia, hemangioblastoma, myelodysplastic,
                       west syndrome, mucocutaneous candidiasis,
                       hypoparathyroidism
  3. surgical        else if T contains any of:
                       stenosis, bypass, cabg, stent, valve replacement,
                       transplant, resection, arthroplasty, surgical,
                       post-op, status post
  4. complex_medical otherwise
```

### Record activity strip (`buildSpectrum` and `density`)

Each patient row in `PatientsPage` renders a three-year monthly activity strip (`SpectrumStrip`) computed by `buildSpectrum` (`frontend/src/components/charts/spectrum.ts`): monthly bins span up to the latest active month across the roster, placing everything older than the window in one leading `Before <month>` column. Each cell's ink opacity maps record counts into four discrete steps (`0` -> `0`, `1` -> `0.42`, `2..4` -> `0.62`, `5..11` -> `0.82`, `>= 12` -> `1.0`) so a single clinical event stays visible beside a month with dozens of lab results.

### Worked example

Consider two patients evaluated by `ClinicalPatient::getCategoryAttribute`:

```text
Patient A conditions:
  ["Hereditary transthyretin amyloidosis", "Coronary artery stenosis"]
  Matches oncology list?      No
  Matches rare_disease list?  Yes ("hereditary", "amyloidosis")
  Result: category = rare_disease  (precedes surgical match "stenosis")

Patient B conditions:
  ["Stage IIIA lung adenocarcinoma", "Hereditary breast cancer"]
  Matches oncology list?      Yes ("adenocarcinoma", "cancer")
  Result: category = oncology      (precedes rare_disease match "hereditary")
```

## Interpretation

Derived categories are heuristic substring tags intended only for roster grouping and visual filtering. Because matching checks `oncology` before `rare_disease` and `surgical`, a patient with both an oncologic and a hereditary or surgical condition is categorized as `oncology`.

On `GET /api/workspace/patients`, `genomic_variants` rows contribute to `counts.genomic` but not to monthly `activity` buckets because the `clinical.genomic_variants` lane has no event date column.

## Limits

- `GET /api/workspace/patients` is not paginated and loads all `rosterVisible` patients in a single response.
- Keyword-based category classification depends on English substrings in `concept_name` and does not inspect coded vocabularies (such as SNOMED CT or ICD-10 hierarchies) or negated clinical notes.
- `POST /api/patients` validates MRN uniqueness against `patients.mrn` and does not deduplicate patients by name and date of birth.

## Access and audit

All patient roster and creation routes require `auth:sanctum`, `RequireAssignedAccount`, and `throttle:api` (300 requests per minute per authenticated user). No role restriction applies under Aurora's open clinical workspace model.

| Method | Endpoint | Audit feature and action |
|---|---|---|
| `GET` | `/api/workspace/patients` | `dashboard` (`phi.access`) |
| `GET` | `/api/patients` | `patients` (`phi.access`) |
| `GET` | `/api/patients/search` | `patients` (`phi.access`) |
| `POST` | `/api/patients` | `patients` (`phi.write`) |

Related capabilities: [Overview](/handbook/overview), [Navigation and search](/handbook/navigation-and-search), [Patient timeline](/handbook/patient-timeline), [Clinical adapters](/handbook/clinical-adapters).

## Implementation sources

- `backend/app/Models/Clinical/ClinicalPatient.php` (`scopeRosterVisible`, `getCategoryAttribute`)
- `backend/app/Services/WorkspaceOverviewService.php` (`patients`, `primaryCondition`, `activity`)
- `backend/app/Http/Controllers/WorkspaceController.php` (`patients`)
- `backend/app/Http/Controllers/PatientController.php` (`index`, `search`, `store`)
- `backend/app/Services/PatientService.php` (`searchPatients`, `createPatient`)
- `backend/routes/api.php` (Workspace and patient route groups), `backend/app/Http/Middleware/LogPhiAccess.php`
- `frontend/src/features/patients/pages/PatientsPage.tsx` (`PatientsPage`, `SORTS`)
- `frontend/src/components/charts/spectrum.ts` (`buildSpectrum`, `density`, `monthIndex`, `mergeActivity`)
