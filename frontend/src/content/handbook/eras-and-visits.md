---
id: eras-and-visits
title: Eras and visits
section: Patient record
order: 120
route: /profiles
status: available
summary: Groups longitudinal clinical events into dated visit occurrences and renders continuous problem and medication era spans in the patient record.
---

## Purpose

Eras and visits organize a patient's longitudinal record into clinical encounters (*visit occurrences*) and merged multi-event spans (*condition eras* and *drug eras*). The `Visits` view associates problems, procedures, medications, labs and vitals, and observations with the encounter during which they occurred, while `Continuous periods` in the `Summary` view plots unbroken condition and medication eras across the patient's history.

## Using it

1. Open a patient record from `Patients` and choose `Visits` in the patient record navigation list.
2. Review visits listed newest first with admission-to-discharge dates, length of stay in days (when discharge is later than admission), and per-domain record counts.
3. Expand an individual visit (or click `Expand all` / `Collapse all`) to inspect records grouped by domain inside that visit, and open any record's action menu (`Flag for review`, `Create task`, or `Discuss`).
4. Expand `Outside any visit` at the bottom of `Visits` to inspect records that fall outside every dated visit window.
5. Open `Summary` to view `Continuous periods` (`Problem` and `Medication` era bars) whenever condition eras or drug eras are stored for the patient.

## Data

| Table or field | Key columns | Notes |
|---|---|---|
| `clinical.visits` | `id`, `patient_id`, `visit_type`, `admission_date`, `discharge_date` | Normalized as `domain = visit` with `start_date = admission_date` and `end_date = discharge_date`. |
| `clinical.condition_eras` | `id`, `patient_id`, `concept_name`, `era_start`, `era_end`, `occurrence_count` | Returned by `ManualAdapter::conditionEras` ordered by `era_start, id` (`condition_code = null`). |
| `clinical.drug_eras` | `id`, `patient_id`, `drug_name`, `era_start`, `era_end`, `gap_days` | Returned by `ManualAdapter::drugEras` ordered by `era_start, id` (`drug_code = null`). |

## Method

### Visit-to-event grouping (`groupEventsByVisit`)

On the client, `groupEventsByVisit` partitions loaded `ClinicalEvent` records into visit occurrences (`domain = 'visit'`) and non-visit events, then assigns each non-visit event to at most one visit in `O((N + V) log V)` worst-case time (`N` non-visit events, `V` visits):

```text
Symbols:
  v_i = visit occurrence i with parsed start timestamp s_i and end timestamp e_i
        (if discharge_date is absent, e_i is taken from the admission date;
         an end recorded as a date, at 00:00 UTC, extends to 23:59:59.999 that day)
  e   = non-visit clinical event with parsed timestamp t = Date.parse(e.start_date)

Step 1 (visit ordering):
  Sort visits by s_i descending; ties keep original array index.
  Visits with missing or unparseable start_date sort after all dated visits
  and are excluded from interval indexing (never coerced to epoch 0).

Step 2 (interval indexing):
  Index visits with finite s_i, finite e_i, and e_i >= s_i in descending s_i order.
  Build a max-segment tree over their end timestamps e_i.

Step 3 (event assignment):
  If t is missing or unparseable -> place e in unassociated.
  Otherwise:
    Binary search for the first indexed visit index lo where s_lo <= t.
    Query the max-segment tree for the smallest index j >= lo with e_j >= t.
    If found -> assign e to visit j (the first matching visit in descending start order).
    Else     -> place e in unassociated.
```

Inside each expanded visit (and inside `Outside any visit`), `PatientVisitView` orders domains as `condition`, `procedure`, `medication`, `measurement`, `observation`, displays length of stay as `Math.round((end - start) / 86_400_000)` days when greater than 0, and annotates out-of-range measurements via `RangeNote` (`Low` / `High`).

### Continuous periods geometry (`EraTimeline`)

`EraTimeline` merges `conditionEras` (`Problem`) and `drugEras` (`Medication`), sorts by lane then `start_date` ascending, and renders each span across `[minStart, max(now, latestEnd)]` with open-ended eras extending to `now` (`to now`) and a minimum bar width of `0.8%`:

```text
min   = min(dateMs(e.start)) across all eras
span  = max(now, max(dateMs(e.end ?? now))) - min    (or 1 if 0)
left  = ((dateMs(e.start) - min) / span) * 100%
width = max(((dateMs(e.end ?? now) - min) / span) * 100% - left, 0.8%)
```

Annotations append `, <occurrence_count> entries` when `occurrence_count > 1` for condition eras and `, <gap_days> days without a supply` when `gap_days > 0` for drug eras.

### Worked example

Executed against `frontend/src/features/patient-profile/utils/visitGrouping.ts::groupEventsByVisit` via Node (`typescript.transpileModule`):

```text
Visits:
  Visit 1 (Inpatient):     2026-01-10 to 2026-01-20
  Visit 2 (Consult):       2026-01-14 to 2026-01-16
  Visit 3 (Undated visit): start = null, end = 2026-02-01

Events:
  Event 10 (CBC):      2026-01-15
  Event 11 (CMP):      2026-01-18
  Event 12 (Prior dx): 2025-12-01

Sorted visit order: [Visit 2 (2026-01-14), Visit 1 (2026-01-10), Visit 3 (null)]

Assignment result:
  Visit 2 -> [Event 10]      (overlapping visits: Visit 2 has later start date than Visit 1)
  Visit 1 -> [Event 11]      (2026-01-18 falls inside Visit 1 only)
  Visit 3 -> []              (null start_date is not indexed and captures no events)
  Unassociated -> [Event 12] (2025-12-01 precedes all dated visits)
```

## Interpretation

When two visits overlap on the same date (such as an outpatient consult occurring during an inpatient admission), the visit with the more recent start date receives the event. Events without a valid start date, or occurring outside every dated visit window, appear under `Outside any visit` rather than being attached to an undated visit.

## Limits

- `ManualAdapter::profileSection` returns `condition_eras` from `clinical.condition_eras` and `drug_eras` from `clinical.drug_eras` (`condition_code` and `drug_code` are `null`), while `observation_periods` returns an empty array (`[]`) because Aurora's clinical schema has no `observation_period` table.
- Visit grouping operates only on events currently loaded in the client; when `event_limit` pagination is active, older visits or older events appear only after loading additional pages.
- Visits whose `discharge_date` precedes `admission_date` (`e_i < s_i`) are excluded from interval matching and receive no grouped events.

## Access and audit

Visit and era data are delivered through `GET /api/patients/{patient}/profile` and `GET /api/patients/{patient}/events`, which require `auth:sanctum`, `RequireAssignedAccount`, and `throttle:api` (300 requests per minute per authenticated user) and are audited by `audit.phi:patients` (`LogPhiAccess`, `phi.access`).

Related capabilities: [Patient timeline](/handbook/patient-timeline), [Clinical adapters](/handbook/clinical-adapters), [Record export](/handbook/record-export).

## Implementation sources

- `frontend/src/features/patient-profile/utils/visitGrouping.ts` (`groupEventsByVisit`, `sortEventsByStartDateDesc`)
- `frontend/src/features/patient-profile/components/PatientVisitView.tsx` (`PatientVisitView`, `EventGroups`, `stay`)
- `frontend/src/features/patient-profile/components/EraTimeline.tsx` (`EraTimeline`)
- `frontend/src/features/patient-profile/components/record/RecordSummary.tsx` (`RecordSummary`)
- `backend/app/Services/Adapters/ManualAdapter.php` (`getVisits`, `getFullProfile`, `profileSection`, `conditionEras`, `drugEras`)
- `backend/database/migrations/2026_03_09_100001_create_clinical_tables.php` (`clinical.visits`, `clinical.condition_eras`, `clinical.drug_eras`)
