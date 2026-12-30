---
id: clinical-adapters
title: Clinical adapters
section: Interoperability
order: 900
status: limited
summary: Pluggable clinical data adapter layer projecting local Aurora clinical tables into native, FHIR R4, or OMOP CDM v5.4 shapes.
---

## Purpose

Aurora separates clinical read operations from storage layout through the `ClinicalDataAdapter` contract so downstream workflows can consume patient records in Aurora's native shape or with attached Health Level Seven Fast Healthcare Interoperability Resources Release 4 (HL7 FHIR R4) [1] or Observational Medical Outcomes Partnership Common Data Model version 5.4 (OMOP CDM v5.4) [2] representations. In the current release, all three adapters read Aurora's local `clinical.*` PostgreSQL tables; no external electronic health record (EHR) or remote FHIR/OMOP server connection is implemented.

## Using it

1. Configure `CLINICAL_DATA_ADAPTER` in the backend environment to `manual` (default), `fhir`, or `omop`.
2. Restart or reload the backend application so the service container binds the chosen `ClinicalDataAdapter` implementation.
3. Open `Patients` from the left sidebar under `Work` and inspect any patient record; the application renders the same clinical fields regardless of adapter mode.
4. When calling clinical data services with the `fhir` or `omop` adapter active, inspect the attached `fhir` or `omop` metadata payloads alongside Aurora's native arrays, or pass `records_only = true` in internal adapter calls to retrieve only the standards projection.

## Data

Adapter configuration lives in `backend/config/clinical.php` (`clinical.adapter`, defaulting to `manual`). All adapters read from Aurora's `clinical.*` schema (`clinical.patients`, `clinical.conditions`, `clinical.medications`, `clinical.procedures`, `clinical.measurements`, `clinical.observations`, `clinical.imaging_studies`, `clinical.visits`, `clinical.clinical_notes`, and `clinical.genomic_variants`).

| Adapter value | PHP class | Standard target | Output structure |
|---|---|---|---|
| `manual` | `ManualAdapter` | Native Aurora arrays | Aurora record arrays only |
| `fhir` | `FhirAdapter` | HL7 FHIR R4 (4.0.1) | Native rows plus `fhir` resource object (or resources only when `records_only = true`) |
| `omop` | `OmopAdapter` | OMOP CDM v5.4 | Native rows plus `omop` table row object (or rows only when `records_only = true`) |

## Method

Both `FhirAdapter` and `OmopAdapter` extend `LocalStandardsAdapter`, which wraps `ManualAdapter`. For each domain query (`getPatient`, `getConditions`, `getMedications`, `getProcedures`, `getMeasurements`, `getObservations`, `getImagingStudies`, `getVisits`, `getNotes`, `getGenomicVariants`), `LocalStandardsAdapter` loads the native rows from `ManualAdapter` and passes them through the adapter's mapper:

- **`FhirAdapter`:** maps each local row to a FHIR R4 resource (`Patient`, `Condition`, `MedicationRequest`, `Procedure`, `Observation`, `ImagingStudy`, `Encounter`, `DocumentReference`).
  - Because measurements, clinical observations, and genomic variants all project onto FHIR `Observation`, their logical IDs are prefixed (`aurora-measurement-{id}`, `aurora-observation-{id}`, `aurora-genomic-variant-{id}`) to prevent ID collisions inside bundles.
  - To satisfy FHIR R4 invariant `con-4` (a condition with an abatement date cannot have clinical status `active`), conditions that carry an `abatement_date` are forced away from `active`.
  - Imaging modalities map to Digital Imaging and Communications in Medicine (DICOM) code system (`DCM`) values, and visits map to HL7 `v3-ActCode` encounter classes.
- **`OmopAdapter`:** projects local rows onto OMOP CDM v5.4 table shapes (`person`, `condition_occurrence`, `drug_exposure`, `procedure_occurrence`, `measurement`, `observation`, `visit_occurrence`, `note`), populating `*_source_value` columns directly from Aurora fields without assigning standard OMOP vocabulary `concept_id` integers.

## Interpretation

Switching `CLINICAL_DATA_ADAPTER` from `manual` to `fhir` or `omop` does not change which database Aurora reads or where writes go. Writes and primary patient screens continue to use Aurora's local `clinical.*` tables. The `fhir` and `omop` adapters provide local standards-shaped projections on top of those tables for interoperability inspection and downstream exporters.

## Limits

- Neither `FhirAdapter` nor `OmopAdapter` connects to an external FHIR R4 server [1], EHR API, or remote OMOP CDM database [2]; both decorate local rows read through `ManualAdapter`.
- `OmopAdapter` outputs source values only and departs from full OMOP CDM v5.4 conformance [2] by not mapping records into standard OHDSI Athena vocabulary `concept_id` integers or populating an `observation_period` table.
- `ManualAdapter::profileSection` returns `condition_eras` from `clinical.condition_eras` and `drug_eras` from `clinical.drug_eras`, while `observation_periods` returns an empty list (`[]`) because the clinical schema has no `observation_period` table; see [Eras and visits](/handbook/eras-and-visits).
- Adapter selection is deployment-wide via environment configuration (`CLINICAL_DATA_ADAPTER`); individual clinicians cannot toggle adapters per request in the user interface.

## Access and audit

Adapter configuration is controlled by server administrators through environment variables and is not writable from the web interface. All clinical endpoints served through the bound adapter remain inside the `auth:sanctum` and `RequireAssignedAccount` middleware stack and write `phi_access` audit records via `audit.phi:*` middleware on patient, genomic, and imaging routes.

Related pages: [FHIR genomics report](/handbook/fhir-genomics-report), [IPS export](/handbook/ips-export), [Record export](/handbook/record-export), [Eras and visits](/handbook/eras-and-visits).

## References

1. Health Level Seven International (HL7). *Fast Healthcare Interoperability Resources (FHIR) Release 4 (v4.0.1)*. 2019. https://hl7.org/fhir/R4/
2. Hripcsak G, Duke JD, Shah NH, et al. Observational Health Data Sciences and Informatics (OHDSI): opportunities for observational researchers. *Studies in Health Technology and Informatics*. 2015. doi:10.3233/978-1-61499-564-7-574 (PMID: 26262116).

## Implementation sources

- `backend/config/clinical.php` (`clinical.adapter`)
- `backend/app/Services/Adapters/ManualAdapter.php` (`ManualAdapter`)
- `backend/app/Services/Adapters/LocalStandardsAdapter.php` (`LocalStandardsAdapter`)
- `backend/app/Services/Adapters/FhirAdapter.php` (`FhirAdapter`)
- `backend/app/Services/Adapters/OmopAdapter.php` (`OmopAdapter`)
- `backend/app/Services/Fhir/FhirValue.php` (`FhirValue`)
