# International Patient Summary (IPS) export: design and acceptance plan

GA plan item: W6-T04 (P3). Status: **proposed, not built.** Checked against IPS 2.0.1 (`hl7.fhir.uv.ips#2.0.1`, FHIR R4 4.0.1).

## Purpose

Let a clinician hand another care team one standard document summarising a patient: problems, medications, procedures and results. Today Aurora exports a genomics report bundle and individual R4 resources, but no patient-level document.

An IPS is an **identified** document. It is for direct care only, and must not be sent through Beacon or Matchmaker Exchange, which carry de-identified data.

## Design

- **Endpoint:** `GET /api/patients/{patient}/ips`, inside the existing `patients` group so sign-in and `audit.phi:patients` apply. It returns the raw bundle as `application/fhir+json`, without Aurora's usual response envelope.
- **Code:** a new `IpsBundleExporter` service that builds on `FhirAdapter` for clinical resources. It adds only what the document needs: the composition, section text and IPS profile references. No second mapping of the same data.
- **Bundle:** type `document`, with an identifier, a timestamp and a `fullUrl` on every entry. The Composition comes first (LOINC 60591-5), then the Patient, then every referenced resource. Every reference must resolve inside the bundle.
- **Author:** a Device resource representing Aurora. No clinician is named as author unless they reviewed the document.

### Sections

| Section | LOINC | IPS | Aurora source |
|---|---|---|---|
| Problems | 11450-4 | Required | `conditions`, not resolved |
| Medications | 10160-0 | Required | `medications`; ended ones keep their stopped status |
| Allergies | 48765-2 | Required | **None.** Aurora has no allergy table |
| Past problems | 11348-0 | Optional | `conditions`, resolved |
| Procedures | 47519-4 | Optional | `procedures` |
| Results | 30954-2 | Optional | `measurements` known to be laboratory results |

Not in the first version: immunizations (no table), vital signs, imaging, clinical notes and genomics. The genomics report stays a separate export.

### Rules for missing data

An IPS that hides a gap is a safety risk, so gaps are stated, never filled:

- **Allergies:** send the section with `emptyReason` `unavailable` and text saying Aurora does not record allergies. Never send "no known allergies".
- **Empty problem or medication list:** also `unavailable`. An empty table does not show that the patient has none.
- **Birth date and procedure date** are required by IPS but optional in Aurora. Send the standard data-absent-reason extension with `unknown`.
- **Laboratory performer** is required by IPS and not stored. Send a performer reference carrying the same extension; do not name Aurora as the laboratory.
- **Uncoded or locally coded entries:** keep the text. Do not guess a code or a code system.

## Decisions needed first

1. Does the roadmap need this for beta? The GA plan makes it conditional.
2. How are laboratory results told apart from vital signs? `measurements` has no category. Proposal: include only an agreed list of LOINC codes and leave the rest out, with a sentence in the section text saying so.
3. Is an export without recorded allergies acceptable to the clinical lead, or should allergy capture come first?

## Acceptance criteria

1. The HL7 validator reports **0 errors** against `Bundle-uv-ips` for three synthetic patients: complete, sparse (no birth date, no codes) and empty (no clinical data).
2. `tests/fhir/validate.sh` covers those bundles, with no undefined code systems beyond its documented external list.
3. The three required sections are always present, each with entries or an `emptyReason`.
4. Tests prove that the allergies section never states or implies "no known allergies", and that missing dates and performers are marked unknown.
5. Every reference resolves inside the bundle, no two entries share a `fullUrl`, and no other patient's data appears.
6. Each section's readable text lists the same items as its coded entries, with all stored text escaped.
7. Anonymous requests are refused, an unknown patient returns 404, and each export writes one PHI audit record.
8. The number of database queries stays constant as the patient's record grows.
9. A clinician reviews one rendered synthetic summary before release.

Codes will be checked for structure only. Checking that each code exists needs a terminology server, which the current test setup does not use.

## Order of work

1. Settle the three decisions.
2. Write the synthetic patients and failing tests.
3. Build the bundle, required sections and missing-data rules, then add the optional sections.
4. Validate, get the clinical review, then add the route.

No database migration is needed unless allergy capture is added.
