---
id: ips-export
title: IPS export
section: Interoperability
order: 920
status: disconnected
summary: Planned HL7 FHIR International Patient Summary (IPS 2.0.1) document export; designed in repository documentation and not yet built.
---

## Purpose

An International Patient Summary (IPS), specified clinically by International Organization for Standardization (ISO) 27269 [1] and encoded in FHIR R4 by the HL7 FHIR IPS Implementation Guide [2], gives a clinician a single standard, identified document summarizing a patient's active problems, medications, allergies, procedures, and key results for handoff to another care team. In Aurora, IPS export is **proposed and not yet built**: a design and acceptance plan exists in `docs/interop/ips-export.md` (general availability plan item W6-T04), but no backend route, exporter class, or frontend action is implemented in the codebase.

## Using it

IPS export is not available in the current release. To share a patient summary today, use the record export options documented in [Record export](/handbook/record-export) or export genomic variants through [FHIR genomics report](/handbook/fhir-genomics-report).

## Data

No runtime endpoint or exporter exists. Under the design plan in `docs/interop/ips-export.md` (checked against `hl7.fhir.uv.ips#2.0.1` and FHIR R4 4.0.1), the proposed `GET /api/patients/{patient}/ips` bundle would map Aurora's local `clinical.*` tables into the following sections:

| Planned IPS section | LOINC code | IPS requirement | Planned Aurora source |
|---|---|---|---|
| Problems | `11450-4` | Required | `clinical.conditions` (not resolved) |
| Medications | `10160-0` | Required | `clinical.medications` |
| Allergies | `48765-2` | Required | None (Aurora has no allergy table) |
| Past problems | `11348-0` | Optional | `clinical.conditions` (resolved) |
| Procedures | `47519-4` | Optional | `clinical.procedures` |
| Results | `30954-2` | Optional | `clinical.measurements` identified as laboratory results |

Immunizations (no table), vital signs, imaging, clinical notes, and genomics are excluded from the planned first version.

## Method

No IPS export algorithm is executed in Aurora today. The planned architecture specifies a `Bundle` of type `document` starting with a `Composition` (LOINC `60591-5`), authored by a `Device` resource representing Aurora, and built on `FhirAdapter` (`backend/app/Services/Adapters/FhirAdapter.php`). To avoid unsafe false negatives, the design specifies explicit missing-data rules:

- Because Aurora has no allergy table, the Allergies section must carry `emptyReason = unavailable` and never state "no known allergies".
- Empty problem or medication tables must likewise emit `emptyReason = unavailable`.
- Missing birth dates, procedure dates, and laboratory performers must carry the standard FHIR `data-absent-reason` extension with `unknown` rather than naming Aurora as the laboratory.

Three design decisions remain open in `docs/interop/ips-export.md` before implementation can begin: whether IPS export is required for beta, how to separate laboratory results from vital signs in `clinical.measurements` (which lacks a category column), and whether exporting without recorded allergies is acceptable to the clinical lead.

## Interpretation

Because IPS export is not implemented, calling `/api/patients/{patient}/ips` returns no resource. Any clinical handoff summary produced from Aurora in the current release comes from [Record export](/handbook/record-export) or [FHIR genomics report](/handbook/fhir-genomics-report), neither of which conforms to the `Bundle-uv-ips` profile.

## Limits

- Not built: there is no `IpsBundleExporter` class, no `/api/patients/{patient}/ips` route, and no IPS export button in the user interface; the planned first version also departs from a complete ISO 27269 / HL7 IPS summary [1, 2] by omitting immunizations and populating the required Allergies section with `emptyReason = unavailable`.
- Aurora currently has no allergy table and no immunization table in `clinical.*`.
- `clinical.measurements` has no category column separating laboratory results from vital signs.
- An IPS document is identified protected health information (PHI) for direct care only and must never be transmitted through de-identified discovery channels ([Beacon v2](/handbook/beacon-v2) or [Matchmaker Exchange](/handbook/matchmaker-exchange)).

## Access and audit

When built, the planned endpoint is specified to sit inside the authenticated `patients` route group (`auth:sanctum`, `RequireAssignedAccount`) with `audit.phi:patients` so anonymous requests are refused and each export records a `phi_access` audit event. No route is registered today.

Related pages: [Record export](/handbook/record-export), [Clinical adapters](/handbook/clinical-adapters), [FHIR genomics report](/handbook/fhir-genomics-report).

## References

1. International Organization for Standardization (ISO). *ISO 27269: Health informatics - International patient summary*. https://www.iso.org/standard/79491.html
2. Health Level Seven International (HL7). *HL7 FHIR International Patient Summary Implementation Guide (IPS 2.0.1, hl7.org/fhir/uv/ips)*. https://hl7.org/fhir/uv/ips/

## Implementation sources

- `docs/interop/ips-export.md` (proposed design, open decisions, and acceptance criteria)
- `backend/app/Services/Adapters/FhirAdapter.php` (`FhirAdapter`, planned upstream resource mapper)
