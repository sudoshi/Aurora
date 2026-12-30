---
id: fhir-genomics-report
title: FHIR genomics report
section: Interoperability
order: 910
route: /genomics
status: available
summary: Exports a patient's stored genomic variants as an HL7 FHIR R4 Bundle with DiagnosticReport and Genomics Reporting variant Observations.
---

## Purpose

Clinical genetics and molecular tumor board teams frequently need to transmit a patient's curated genomic findings to downstream electronic health records (EHRs) or external reporting systems in a standard machine-readable format. Aurora exports a patient's genomic variants as an identified Health Level Seven Fast Healthcare Interoperability Resources Release 4 (HL7 FHIR R4) [1] `Bundle` modeled on the HL7 FHIR Genomics Reporting Implementation Guide [2].

## Using it

1. Open a patient record and choose `Genomics` in the patient record navigation list.
2. Confirm that the patient's variants have been imported and reviewed in `All variants`.
3. Click `FHIR report` to open the `FHIR genomics report` dialog, inspect the summary (or switch between `Show JSON` and `Show summary`), and click `Download bundle` to save the JSON file.
4. Save or transmit the downloaded FHIR R4 JSON `Bundle` only over channels authorized for identified protected health information (PHI).

## Data

- **Inputs:** `clinical.patients` (demographics and medical record number) and all rows for that patient in `clinical.genomic_variants` (gene symbol, chromosome, 1-based genomic position, reference allele, alternate allele, genome build, Human Genome Variation Society (HGVS) coding and protein expressions, zygosity, variant allele frequency (VAF), clinical significance, and variant type).
- **Output:** JSON FHIR R4 `Bundle` (`resourceType: "Bundle"`, `type: "collection"`) containing:
  - One `Patient` resource
  - One `DiagnosticReport` resource profiling `http://hl7.org/fhir/uv/genomics-reporting/StructureDefinition/genomic-report` with Logical Observation Identifiers Names and Codes (LOINC) code `51969-4` (`Genetic analysis report`)
  - One `Observation` resource per stored variant profiling `http://hl7.org/fhir/uv/genomics-reporting/StructureDefinition/variant` with LOINC code `69548-6` (`Genetic variant assessment`) and categories `laboratory` and `GE`

## Method

`FhirGenomicsReportExporter::export` builds the `Bundle` from the patient record and the patient's `clinical.genomic_variants` rows. For each variant `Observation`, it populates both standard LOINC components defined by the FHIR Genomics Reporting specification and Aurora-namespaced components (`https://aurora.acumenus.net/fhir/CodeSystem/aurora-genomics-components`):

| Variant attribute | LOINC component code | Encoding notes |
|---|---|---|
| Gene studied | `48018-6` | HGNC symbol in `valueCodeableConcept.text` |
| Reference sequence assembly | `62374-4` | LOINC answer code (`LA14029-5` for `GRCh37`, `LA26806-2` for `GRCh38`) |
| Genomic reference sequence | `48013-7` | NCBI RefSeq accession (`http://www.ncbi.nlm.nih.gov/refseq`) via `GenomeBuild::refSeq` |
| Genomic allele start-end | `81254-5` | `valueRange.low.value` holding 1-based genomic position |
| Genomic coordinate system | `92822-6` | LOINC answer code `LA30102-0` (`1-based character counting`) |
| Genomic ref allele | `69547-8` | Reference nucleotide in `valueString` |
| Genomic alt allele | `69551-0` | Alternate nucleotide in `valueString` |
| Allelic state | `53034-5` | LOINC answer code (`LA6706-1` heterozygous, `LA6705-3` homozygous) |
| Sample variant allelic frequency | `81258-6` | Numeric `valueQuantity` (`http://unitsofmeasure.org`, code `1`) when recorded |

The `DiagnosticReport.result` array references every emitted variant `Observation` inside the bundle.

## Interpretation

The exported FHIR `Bundle` is an identified clinical document (`type: "collection"`) containing the patient's demographics alongside variant-level `Observation` resources. It is intended for direct care or authorized institutional exchange and must not be sent through de-identified discovery networks such as [Beacon v2](/handbook/beacon-v2) or [Matchmaker Exchange](/handbook/matchmaker-exchange).

## Limits

- The exporter departs from full HL7 FHIR Genomics Reporting IG guidance [2] by emitting a `collection` bundle rather than a `document` bundle with a `Composition` header or a formal laboratory performer `Organization` resource, and by pairing standard LOINC components with Aurora-specific extension codes.
- It exports all rows stored in `clinical.genomic_variants` for the patient and does not filter by ACMG/AMP classification lock status or clinical significance unless filtered externally by the consumer.
- Only single-nucleotide and small insertion/deletion variant fields stored on `clinical.genomic_variants` are emitted; structural variants, copy-number segments, and pharmacogenomic star-allele diplotypes are not represented as separate FHIR Genomics Reporting profiles.
- Code validation against an external terminology server (such as HGNC or LOINC validation) is not run at export time.

## Access and audit

`GET /api/genomics/patients/{patient}/fhir-report` (`GenomicsController::fhirReport`) requires Sanctum authentication (`auth:sanctum`), an active assigned account (`RequireAssignedAccount`), and passes through `audit.phi:genomics`, which records a `phi_access` entry in `app.user_audit_logs` on every export.

Related pages: [Genomic uploads](/handbook/genomic-uploads), [Variant table and actionability](/handbook/variant-table-and-actionability), [Clinical adapters](/handbook/clinical-adapters), [Record export](/handbook/record-export).

## References

1. Health Level Seven International (HL7). *Fast Healthcare Interoperability Resources (FHIR) Release 4 (v4.0.1)*. 2019. https://hl7.org/fhir/R4/
2. Health Level Seven International (HL7). *HL7 FHIR Genomics Reporting Implementation Guide*. https://hl7.org/fhir/uv/genomics-reporting/

## Implementation sources

- `backend/app/Services/Genomics/FhirGenomicsReportExporter.php` (`FhirGenomicsReportExporter`)
- `backend/app/Http/Controllers/GenomicsController.php` (`GenomicsController::fhirReport`)
- `backend/routes/api.php` (`GET /api/genomics/patients/{patient}/fhir-report`)
- `frontend/src/features/genomics/api/genomicsApi.ts` (`getFhirReport`)
- `frontend/src/features/genomics/hooks/useGenomics.ts` (`useFhirReport`)
- `frontend/src/features/genomics/components/FhirReportDialog.tsx` (`FhirReportDialog`)
- `frontend/src/features/patient-profile/components/PatientGenomicsTab.tsx` (`PatientGenomicsTab`)
