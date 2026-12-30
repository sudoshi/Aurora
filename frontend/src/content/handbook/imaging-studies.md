---
id: imaging-studies
title: Imaging studies
section: Imaging
order: 400
route: /imaging
status: available
summary: Lists and inspects patient imaging studies, links studies to patients, indexes DICOMweb metadata from Orthanc, and extracts AI-flagged study features.
---

## Purpose

Imaging studies manage the study- and series-level inventory of Digital Imaging and Communications in Medicine (DICOM) exams attached to patients, support deterministic DICOMweb indexing from Orthanc and allowlisted local imports, present a patient's longitudinal imaging and drug-era timeline, and provide measurement-based feature extraction and template suggestions.

## Using it

1. Open `Imaging` (`Medical imaging`) from the `Evidence` group in the left sidebar and switch between `Studies`, `Patient history`, `AI features`, `Imaging criteria`, and `Population`.
2. On `Studies`, check each row's image count, `Example scan` or `Not stored` status. Select one or more studies and click `Link to patient`. Review the selected study identifiers, dates and current patient links. Select the destination, verify the name and MRN, and choose `Link` only if every selected study belongs there. This moves all measurements with the studies. Use `Cancel` to exit without submitting.
3. Under `Bring in studies`, review `Queue DICOMweb index` and `Folder on the server` (`Queue import`) alongside `Import runs` (both import controls are turned off in synthetic beta; studies cannot be added from an image archive).
4. On `Patient history` (or `Imaging` in a patient record's navigation list), inspect `Studies and treatment`, `Measurements over time`, `Treatment response`, and `All studies` (tick two studies and click `Compare studies` for a side-by-side comparison of images or labeled example scans alongside recorded measurements).
5. Select any study to open its detail page with tabs `Images` (shown when the study is indexed or carries an example scan), `Measurements`, `Segmentations`, `Features`, and `Metadata` (which states `No. An example scan from a different person is shown instead` under `Images stored` for mapped example scans), plus actions `Link to patient`, `Index series`, and `Extract features`.

In `Studies and treatment`, a filled bar spans the recorded treatment dates. A hollow diamond marks the start of a treatment with an unknown end date. The record does not establish whether it continued. Focus a marker to inspect the dates, or use `Show as table` for all entries, including undated studies and earlier treatments outside the chart.

## Data

### Core tables

| Table | Key columns | Notes |
|---|---|---|
| `clinical.imaging_studies` | `id`, `patient_id`, `study_uid` (DICOM `StudyInstanceUID`), `modality`, `study_date`, `description`, `body_part`, `laterality`, `accession_number`, `num_series`, `num_instances`, `dicom_endpoint`, `source_type`, `source_id` | Status formats as `indexed` when `dicom_endpoint = 'orthanc'`, `source_type = 'orthanc'`, or `dicom_endpoint` contains `dicom-web`; otherwise `pending`. `ImagingFormatter::formatStudy` also attaches `example_scan` (`ExampleScans::forStudy`) when both `beta.synthetic` and `imaging_viewer.enabled` are true and `study_uid` matches one of the 12 mapped entries in `example-scans.json`. Display labels group modality codes (`MR`/`MRI` as `MRI`, `PT`/`PET` as `PET`, `XR`/`CR`/`DX` as `X-ray`, and `OP` as `Eye photography`). |
| `clinical.imaging_series` | `imaging_study_id`, `series_uid`, `series_number`, `modality`, `description`, `num_instances`, `source_type`, `source_id` | Upserted on `series_uid`. |
| `clinical.imaging_ingestion_runs` | `run_type` (`dicomweb_index`, `local_import`, `auto_link`), `status` (`queued`, `running`, `succeeded`, `failed`), `fingerprint` (SHA-256), `parameters`, `result`, counts, timestamps | Deduplicates active `queued`/`running` runs with identical `(run_type, fingerprint)`. |
| `clinical.imaging_features` | `imaging_study_id`, `patient_id`, `feature_type`, `algorithm_name`, `feature_name`, `value_text`, `body_site`, `confidence`, `requires_review`, `source_type`, `metadata` | AI-extracted features always set `requires_review = true`, `source_type = 'ai_feature_extraction'`, and `metadata.verified = false`. |

## Method

### Deterministic DICOMweb patient resolution (`ImagingIngestionService::resolvePatient`)

During DICOMweb indexing (`POST /api/imaging/studies/index-from-dicomweb`, `limit` clamped `1`..`500`, default `100`), Aurora resolves DICOM `PatientID` (`00100020`) and optional `IssuerOfPatientID` (`00100021`) strictly by exact match:

```text
1. clinical.patient_identifiers where identifier_value = PatientID
   and identifier_type in {dicom_patient_id, tcia_subject, tcga_barcode, cptac_barcode}
   and source_system = IssuerOfPatientID (when issuer is present):
     1 unique patient  -> matched
     >1 unique patient -> skipped (ambiguous_patient_identifier)
2. Same identifier_type set without source_system filter:
     1 unique patient  -> matched
     >1 unique patient -> skipped (ambiguous_patient_identifier)
3. clinical.patients where mrn = PatientID:
     found             -> matched
     otherwise         -> skipped (no_patient_mapping)
```

When DICOM `BodyPartExamined` (`00180015`) is absent, `inferBodyPart` maps lowercase study description substrings to `Chest`, `Abdomen`, `Pelvis`, `Brain`, `Breast`, or `Spine`.

### Measurement template suggestion (`ImagingStudyService::suggestTemplate`)

Evaluates `modality` (uppercased) and `body_part` (lowercased) in strict order:

| Condition | Suggested template | Suggested fields |
|---|---|---|
| `modality = PT` or `body_part` contains `lymph` | `pet-lymphoma` | `suvmax` (`g/mL`), `metabolic_tumor_volume` (`cm3`), `total_lesion_glycolysis` (`g`) |
| `modality = CT` and `body_part` contains `chest` | `ct-chest-recist` | `longest_diameter` (`mm`), `perpendicular_diameter` (`mm`), `density_hu` (`HU`) |
| `modality` in `{MR, MRI}` and `body_part` contains `brain` | `brain-rano` | `longest_diameter` (`mm`), `perpendicular_diameter` (`mm`), `tumor_volume` (`cm3`) |
| `body_part` contains `abdomen` or `liver` | `abdominal-tumor-volumetrics` | `tumor_volume` (`cm3`), `longest_diameter` (`mm`), `enhancement_ratio` (`ratio`) |
| Otherwise | `general` | `longest_diameter` (`mm`) |

### AI feature extraction (`extractNlp`)

`POST /api/imaging/studies/{id}/extract-nlp` calls FastAPI `POST /api/ai/imaging/extract-features`, which passes up to the 20 latest recorded measurements (no image pixels) to Ollama, validates provenance (`data_source = 'ai_generated'`, `verified = false`, `confidence` in `[0, 1]`, max 100 features), and atomically replaces prior unreviewed AI features for that study inside a locked transaction.

## Interpretation

There is no automatic-linking action in the interface. `POST /api/imaging/studies/auto-link` always returns HTTP 422 by design (`ImagingController::autoLinkStudies`): an import links each study by its DICOM patient identifier before insert and quarantines unmatched studies, and any remaining studies are linked manually with `Link to patient`.

## Limits

- `POST /api/imaging/studies/auto-link` always returns HTTP 422 by design because Aurora does not maintain a staged unlinked-study table; studies without a matching DICOM patient identifier during import must be linked manually via `Link to patient`.
- `extract-nlp` summarizes only stored numeric measurements (never DICOM pixel data or radiology reports) and fails with Hypertext Transfer Protocol (HTTP) status 503 when Ollama is unavailable.
- `index-from-dicomweb`, `index-series`, and `import-local/trigger` require a configured Orthanc server or allowlisted `IMAGING_LOCAL_IMPORT_COMMAND` / `IMAGING_LOCAL_IMPORT_ROOTS` and stay turned off in synthetic beta deployments; studies cannot be added from an image archive there.
- The imaging viewer is off unless the operator connects it (`IMAGING_VIEWER_ENABLED=true`, set via `BETA_IMAGING_ENABLED=true` in the beta deployment). When connected on a synthetic site, 12 of the synthetic studies open a public TCIA scan belonging to a different person (labeled `Example scan from a different person.` with what it shows, its TCIA source, and its license); reports and measurements stay synthetic, measurements drawn on an example scan are not saved, pancreas records have no example scan, and all other studies still show no stored images. See [Archive viewer](/handbook/archive-viewer).

## Access and audit

All imaging study routes require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), and `audit.phi:imaging` (`LogPhiAccess`: `phi.access` on `GET`, `phi.write` on `POST`). No role restriction applies under Aurora's open clinical workspace model.

Key routes: `/api/imaging/stats`, `/api/imaging/studies`, `/api/imaging/studies/{id}`, `/api/imaging/studies/{id}/index-series`, `/api/imaging/studies/{id}/extract-nlp`, `/api/imaging/studies/{id}/link-person`, `/api/imaging/studies/{id}/suggest-template`, `/api/imaging/studies/index-from-dicomweb`, `/api/imaging/studies/bulk-link`, `/api/imaging/studies/auto-link`, `/api/imaging/ingestion-runs*`, `/api/imaging/features`, `/api/imaging/import-local/trigger`, `/api/imaging/patients`, `/api/imaging/patients/{personId}/timeline`, `/api/imaging/patients/{personId}/studies`, and legacy `/api/patients/{patient}/imaging*`.

Related capabilities: [Lesion measurements](/handbook/lesion-measurements), [Response assessment](/handbook/response-assessment), [Volumetrics and segmentation](/handbook/volumetrics-and-segmentation), [Archive viewer](/handbook/archive-viewer).

## Implementation sources

- `backend/app/Services/Imaging/ImagingStudyService.php` (`stats`, `paginateStudies`, `findStudyDetail`, `indexSeries`, `extractNlp`, `paginateFeatures`, `patientTimeline`, `patientStudies`, `patientsWithImaging`, `linkStudyToPerson`, `bulkLinkStudies`, `suggestTemplate`)
- `backend/app/Services/Imaging/ImagingIngestionService.php` (`createOrReuseRun`, `processDicomwebIndex`, `processLocalImport`, `processAutoLink`, `pathIsAllowlisted`, `resolvePatient`, `inferBodyPart`)
- `backend/app/Services/Imaging/ImagingFormatter.php` (`formatStudy`, `formatFeature`)
- `backend/app/Services/Imaging/ExampleScans.php` (`enabled`, `forStudy`, `contains`)
- `backend/resources/imaging/example-scans.json`
- `backend/app/Http/Controllers/ImagingController.php`
- `backend/routes/api.php` (Imaging route groups)
- `frontend/src/features/imaging/pages/ImagingPage.tsx` (`ImagingPage`)
- `frontend/src/features/imaging/pages/ImagingStudyPage.tsx` (`ImagingStudyPage`, `StudyActions`)
- `frontend/src/features/imaging/components/StudyImages.tsx` (`StudyImages`, `ExampleScanNotice`)
- `frontend/src/features/imaging/lib/images.ts` (`hasImages`)
- `frontend/src/features/imaging/components/ImagingStudiesTab.tsx` (`ImagingStudiesTab`)
- `frontend/src/features/imaging/components/StudyDetails.tsx` (`StudyMetadata`)
- `frontend/src/features/imaging/components/StudyComparisonViewer.tsx` (`StudyComparisonViewer`)
- `frontend/src/features/imaging/components/ImagingIngestion.tsx` (`ImagingIngestion`, `Runs`)
- `frontend/src/features/imaging/components/PatientImagingHistory.tsx` (`PatientImagingHistory`)
- `frontend/src/features/imaging/components/StudyBrowser.tsx` (`StudyBrowser`)
- `frontend/src/features/patient-profile/components/PatientImagingTab.tsx` (`PatientImagingTab`)
- `frontend/src/features/imaging/lib/labels.ts` (`modalityName`)
