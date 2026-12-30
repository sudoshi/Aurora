---
id: record-export
title: Record export
section: Patient record
order: 160
route: /profiles
status: available
summary: Exports a patient's complete dated clinical events for one domain or all six domains as an RFC-4180 CSV file with spreadsheet formula neutralization.
---

## Purpose

Record export downloads a patient's complete clinical event history for offline analysis, quality review, or sharing outside the browser without losing older pages when timeline pagination is active. Both the server-streamed export and the client fallback neutralize spreadsheet formula prefixes to prevent comma-separated values (CSV) injection.

## Using it

1. Open a patient record from `Patients` and choose `All records` in the patient record navigation list.
2. Select a record type filter (`All` or one of the six event domains) according to the slice you want to export.
3. Click `Export CSV` to download `patient-<id>-<domain>.csv` from the server (or select specific tests in `Labs and vitals` to export `patient-<id>-selected-labs.csv` for those loaded measurements).
4. Open the downloaded file in a spreadsheet or statistical tool; formula-leading text cells carry a leading apostrophe so spreadsheet software treats them as plain text.

## Data

`GET /api/patients/{patient}/events.csv` accepts an optional `domain` query parameter (`all`, `condition`, `medication`, `procedure`, `measurement`, `observation`, or `visit`; default `all`) and streams UTF-8 CSV (`Content-Type: text/csv; charset=UTF-8`, `Cache-Control: no-store, private`) with filename `patient-{id}-{domain}.csv`.

Every export uses the same seven columns (`PatientEventService::CSV_HEADER`):

| Column | Source across domains |
|---|---|
| `domain` | `condition`, `medication`, `procedure`, `measurement`, `observation`, or `visit` |
| `concept_code` | `concept_code` (`null` for `visit`) |
| `concept_name` | `concept_name` (`condition`), `drug_name` (`medication`), `procedure_name` (`procedure`), `measurement_name` (`measurement`), `observation_name` (`observation`), `visit_type` (`visit`) |
| `start_date` | ISO-8601 JSON timestamp from `onset_date`, `coalesce(start_date, created_at)`, `performed_date`, `measured_at`, `observed_at`, or `admission_date` |
| `end_date` | ISO-8601 JSON timestamp from `resolution_date` (`condition`), `end_date` (`medication`), or `discharge_date` (`visit`); empty otherwise |
| `value` | `coalesce(value_text, trim_scale(value_numeric)::text)` (`measurement`, `observation`); empty otherwise |
| `unit` | `unit` (`measurement`); empty otherwise |

## Method

### Single-query snapshot ordering

`PatientEventService::export` builds a `UNION ALL` across the selected domain tables inside a single database query, orders rows by `start_date DESC NULLS LAST, position ASC, id DESC` (where `position` preserves the fixed domain order `condition`, `medication`, `procedure`, `measurement`, `observation`, `visit`), and starts the cursor before streaming headers so a database failure returns an error response instead of a truncated CSV download.

### Formula neutralization

Before writing `concept_code`, `concept_name`, `value`, and `unit`, `PatientEventService::plainText` checks whether the string is non-numeric and begins with a spreadsheet formula trigger (including ASCII and fullwidth Unicode operators or leading tab/newline characters):

```text
Symbols:
  v = cell string (null mapped to "")

Server rule (PatientEventService::plainText):
  if not is_numeric(v) and v matches /^\s*[=+\-@＝＋－＠]|^[\t\r\n]/u:
      output "'" + v
  else:
      output v
```

All rows are written with `fputcsv(..., escape: '')` for RFC-4180 quoting. The client-side fallback (`formatCsvCell` in `csvExport.ts`) preserves JavaScript `number` values verbatim and prefixes strings matching `/^[\t\r]|^[\s]*[=+\-@]/` with `'`.

### Worked example

Running `PatientEventService::plainText` on six sample values:

```text
Input           Server output   Reason
=CMD|test       '=CMD|test      Non-numeric and starts with '=' -> neutralized
-4.5            -4.5            is_numeric('-4.5') is true -> numeric preserved
-abc            '-abc           Non-numeric and starts with '-' -> neutralized
+12             +12             is_numeric('+12') is true -> numeric preserved
@SUM(A1)        '@SUM(A1)       Non-numeric and starts with '@' -> neutralized
Normal text     Normal text     No formula prefix -> unchanged
```

## Interpretation

The server export always includes every event in the selected domain(s) from the database, even when the browser timeline is displaying only the first 300 events under cursor pagination. Leading apostrophes in text fields are intentional formula-injection guards, not clinical punctuation.

## Limits

- Record export covers the six clinical event domains (`condition`, `medication`, `procedure`, `measurement`, `observation`, `visit`); clinical notes, imaging studies, genomic variants, flags, and tasks are not included in `events.csv`.
- For structured standards-based exchange, use [FHIR genomics report](/handbook/fhir-genomics-report), [IPS export](/handbook/ips-export), or [Phenopacket exchange](/handbook/phenopacket-exchange).
- Numeric strings beginning with `+` (such as `+12`) satisfy PHP `is_numeric` and pass without a leading apostrophe on the server, whereas the client helper (`formatCsvCell`) prefixes string values starting with `+`.

## Access and audit

`GET /api/patients/{patient}/events.csv` requires `auth:sanctum`, `RequireAssignedAccount`, and `throttle:api` (300 requests per minute per authenticated user), and is audited by `audit.phi:patients` (`LogPhiAccess`, `phi.access`). Responses send `Cache-Control: no-store, private`.

Related capabilities: [Patient timeline](/handbook/patient-timeline), [IPS export](/handbook/ips-export), [FHIR genomics report](/handbook/fhir-genomics-report).

## Implementation sources

- `backend/app/Http/Controllers/PatientEventController.php` (`export`)
- `backend/app/Services/PatientEventService.php` (`CSV_HEADER`, `SOURCES`, `export`, `exportQuery`, `csvCells`, `plainText`)
- `frontend/src/features/patient-profile/utils/csvExport.ts` (`formatCsvCell`, `eventsToCsv`, `downloadEventsAsCsv`)
- `frontend/src/features/patient-profile/components/PatientRecord.tsx` (`exportCsv`)
- `frontend/src/features/patient-profile/components/record/RecordList.tsx` (`RecordList`)
- `frontend/src/features/patient-profile/components/PatientLabPanel.tsx` (`exportRows`)
- `backend/routes/api.php` (Patient route group), `backend/app/Http/Middleware/LogPhiAccess.php`
