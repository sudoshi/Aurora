---
id: laboratory-trends
title: Laboratory trends
section: Patient record
order: 130
route: /profiles
status: available
summary: Groups numeric patient measurements by test and unit, flags one- and two-sided reference bounds, plots inline and expanded charts, and supports bulk actions.
---

## Purpose

Laboratory trends summarize a patient's serial numeric measurements and vital signs (such as hemoglobin, creatinine, estimated glomerular filtration rate, or tumor markers) by test and unit so clinicians can inspect the latest result, compare it with the previous value and reported reference interval [1], filter for abnormal values, and expand an interactive chart and full chronological table for any test.

## Using it

1. Open a patient record from `Patients` and choose `Labs and vitals` in the patient record navigation list.
2. Search by test name with `Search tests`, or filter the table using `All`, `Latest out of range`, or `Ever out of range`.
3. Read each row's `Latest` value and `Low` or `High` badge, numeric `Change` from the preceding measurement, `Reference range`, inline `Trend` sparkline, and `Date`.
4. Select any test name to expand its interactive time-series chart (with shaded reference band and hover readout) and reverse-chronological value table.
5. Open the row action menu (`Flag for review`, `Create task`, or `Discuss`) on any historical value inside the expanded table to act on that measurement.
6. Select checkboxes beside one or more tests to bulk-flag, discuss in `Team activity` (`Ctrl+Shift+C`), or export selected numeric measurements to CSV.
7. Scroll below the table under `Results without a number` (visible when `All` is selected) to review qualitative or text-only measurements.

## Data

Inputs are loaded `ClinicalEvent` items from `clinical.measurements` (`domain = 'measurement'`) via `GET /api/patients/{patient}/profile` or `GET /api/patients/{patient}/events?domain=measurement`:

| Field | Role in `buildLabSeries` |
|---|---|
| `concept_code`, `concept_name`, `unit` | Grouping key is `${concept_code ?? concept_name}\|${unit ?? ""}` so results in different units never share one chart axis. |
| `value_numeric` | Required finite numeric value for series construction; rows with `value_numeric == null` appear separately under `Results without a number`. |
| `start_date`, `id` | Measurement timestamp (`measured_at`) and tie-breaker `id` used to sort series oldest first. |
| `reference_range_low`, `reference_range_high` | Optional lower and upper numeric reference bounds; either bound may appear alone (one-sided range). |

## Method

### Grouping, sorting, and reference-range classification (`buildLabSeries`, `rangePosition`, `rangeText`)

1. **Grouping by test and unit:** filters `domain === "measurement"` with non-null finite `value_numeric`, grouping by `${concept_code ?? concept_name}|${unit ?? ""}`. Within each group, rows sort ascending by `dateMs(start_date)` and then by `id`. Series are sorted alphabetically by `name`.
2. **Per-value range classification (`rangePosition`):** each individual measurement is evaluated against the bounds reported on that row, supporting both two-sided and one-sided ranges:

```text
rangePosition(v, low, high):
  if low is null and high is null  -> "unknown"
  else if low is not null and v < low   -> "low"
  else if high is not null and v > high -> "high"
  else                                  -> "in"

isOutside(pos) = (pos == "low" or pos == "high")
everOutside    = true if any value in series has isOutside(position); false otherwise
```

3. **Series display range and change:** the series header `low` and `high` take the bounds from the **latest** row in the sorted series that reports at least one bound. `rangeText` formats both bounds as `"{low} to {high} {unit}"`, lower-only as `"{low} {unit} or more"`, upper-only as `"{high} {unit} or less"`, or `"No range reported"`. The `Change` column computes `latest.value - previous.value` (displaying `"No change"` when `0`, signed difference with up to 3 decimal digits otherwise, and blank when only 1 result exists).

### Chart scaling (`labScale`, `LabSpark`, `LabChart`)

Both the row sparkline (`LabSpark`, shown when `values.length > 1`) and expanded interactive plot (`LabChart`) map timestamps linearly across `[2%, 98%]` horizontally (`50%` if all points share one timestamp) and map values vertically over `[min - pad, max + pad]` where `min` and `max` include both all plotted values and any reported `low`/`high` reference bounds, with `pad = (max - min || abs(max) || 1) * 0.12`. When at least one bound is present, a shaded reference band spans from `y(high)` (or top `0%` for lower-only ranges) to `y(low)` (or bottom `100%` for upper-only ranges).

### Worked example

Executed against `frontend/src/features/patient-profile/utils/labs.ts::buildLabSeries` and `rangeText` via Node (`typescript.transpileModule`):

```text
Inputs (4 measurements):
  1. Hemoglobin (718-7), 11.4 g/dL, range 12.0..16.0, 2026-01-10
  2. Hemoglobin (718-7), 12.8 g/dL, range 12.0..16.0, 2026-02-15
  3. Hemoglobin (718-7), 128  g/L,  range 120..160,   2026-02-15
  4. eGFR       (33914-3), 52 mL/min, range >= 60 (high = null), 2026-02-15

Output series (3 groups, sorted by name):
  eGFR (key "33914-3|mL/min"):
    range = "60 mL/min or more", latest = 52 (position = "low"), everOutside = true
  Hemoglobin (key "718-7|g/dL"):
    range = "12 to 16 g/dL", latest = 12.8 (position = "in", change = +1.4), everOutside = true
  Hemoglobin (key "718-7|g/L"):
    range = "120 to 160 g/L", latest = 128 (position = "in"), everOutside = false
```

Hemoglobin in `g/dL` and `g/L` stays separated into two series, eGFR's lower-only bound classifies `52 < 60` as `low`, and Hemoglobin (`g/dL`) retains `everOutside = true` from the earlier `11.4 g/dL` result even though the latest value (`12.8 g/dL`) returned to range.

## Interpretation

- `Latest out of range` filters to tests whose most recent measurement is `low` or `high`; `Ever out of range` also includes tests that were abnormal earlier in the loaded history and later normalized.
- Separating series by `unit` prevents mixing incompatible scales (for example `g/dL` vs `g/L`) on a single trend line; if the same test was recorded under two unit spellings, it appears as two rows.
- Each historical measurement is evaluated against the reference bounds recorded on that measurement, whereas the series chart band reflects the latest row carrying bounds.

## Limits

- Only measurements currently loaded in the patient record appear in `Labs and vitals`; when pagination (`event_limit = 300`) is active, older measurements are omitted from `Change`, `Ever out of range`, and the chart until older pages are loaded.
- No automatic unit conversion is performed across differing unit strings (such as `mg/dL` vs `mmol/L`).
- Selecting tests for CSV export downloads `patient-<id>-selected-labs.csv` from the browser using loaded rows (`downloadEventsAsCsv`); use `Export CSV` in `All records` for a complete server-streamed export when measurements are partially loaded.
- Reference-range flags compare each result strictly against the stored laboratory bounds on that row (supporting one-sided and two-sided intervals) and depart from full CLSI/IFCC reference-interval practice [1] by not stratifying bounds dynamically by age, sex, pregnancy status, or analytical method when stored bounds are absent.

## Access and audit

Laboratory measurements are served through `GET /api/patients/{patient}/profile` and `GET /api/patients/{patient}/events?domain=measurement`, which require `auth:sanctum`, `RequireAssignedAccount`, and `throttle:api` (300 requests per minute per authenticated user), and are audited by `audit.phi:patients` (`LogPhiAccess`, `phi.access`).

Related capabilities: [Patient timeline](/handbook/patient-timeline), [Record export](/handbook/record-export), [Flags and tasks](/handbook/flags-and-tasks).

## References

1. Horowitz GL. Reference intervals: practical aspects. *EJIFCC*. 2008;19(2):95-105. PMID: 27683304 (PMCID: PMC4975204); Clinical and Laboratory Standards Institute (CLSI) Guideline EP28-A3c (*Defining, Establishing, and Verifying Reference Intervals in the Clinical Laboratory*).

## Implementation sources

- `frontend/src/features/patient-profile/utils/labs.ts` (`buildLabSeries`, `isOutside`, `rangeText`)
- `frontend/src/features/patient-profile/utils/events.ts` (`rangePosition`, `eventValue`, `formatNumber`, `dateMs`)
- `frontend/src/features/patient-profile/components/PatientLabPanel.tsx` (`PatientLabPanel`, `Detail`, `change`)
- `frontend/src/features/patient-profile/components/record/LabChart.tsx` (`labScale`, `LabSpark`, `LabChart`)
- `backend/app/Http/Controllers/PatientController.php` (`profile`), `backend/app/Http/Controllers/PatientEventController.php` (`index`)
