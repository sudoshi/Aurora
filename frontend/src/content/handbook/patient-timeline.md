---
id: patient-timeline
title: Patient timeline
section: Patient record
order: 110
route: /profiles
status: available
summary: Renders a patient's longitudinal history across six clinical domains with duration bars, daily point lanes, time-window panning, and cursor pagination.
---

## Purpose

The patient timeline presents a single patient's longitudinal clinical events across conditions, medications, procedures, visits, measurements, and observations on a shared calendar axis. Problems and medications render as duration bars (distinguishing active entries from ended entries), while frequent observations collapse onto daily point tracks. Selective profile loading and encrypted cursor pagination keep long histories responsive without silent truncation.

## Using it

1. Open `Patients` and select a record. Check the name, MRN and date of birth where available before working in the record. On `Summary`, choose `Show as table` to read counts, or focus `Inspect record period` and use the arrow keys to move between periods. `Home` and `End` jump to the first and last periods. `Escape` closes the readout.
2. Switch across views in the patient record navigation list: `Summary`, `Timeline`, `All records`, `Labs and vitals`, `Visits`, `Notes`, `Imaging`, `Genomics`, `Diagnostic odyssey`, and (when permitted) `Similar patients`.
3. On `Timeline`, type in `Highlight records` to dim non-matching marks, choose a time window (`1 year`, `3 years`, `10 years`, or `All`), pan with `Earlier` and `Later`, and toggle individual domain filter chips.
4. Select a bar or point, or focus it with `Tab` and press `Enter`, to review its events in the list below. Marks close together in time may appear on separate lines. Read the date in the detail list.
5. On `All records`, filter by record type, search by name, code, or result, and use the load-older notice whenever a domain is partially loaded (`event_limit = 300`).
6. Open any record's action menu (`Flag for review`, `Create task`, or `Discuss`) or click `Team activity` (`Ctrl+Shift+C`) to collaborate on specific records.

## Data

### Profile sections and event domains

`GET /api/patients/{patient}/profile` supports three query parameters:

| Parameter | Constraints | Behavior |
|---|---|---|
| `sections` | Comma-separated subset of `conditions`, `medications`, `procedures`, `measurements`, `observations`, `visits`, `notes`, `imaging`, `genomics`, `condition_eras`, `drug_eras`, `observation_periods` | Only requested sections plus `patient` are returned; omitted sections are absent rather than empty. An empty string or unknown name returns Hypertext Transfer Protocol (HTTP) status 422. |
| `records_only` | Boolean | Omits adapter standards projections (FHIR or OMOP wrapper payloads) to reduce transfer size. |
| `event_limit` | Integer `1`..`500`; prohibited unless `records_only` is true | Caps each requested event domain (`condition`, `medication`, `procedure`, `measurement`, `observation`, `visit`) to the newest `event_limit` rows and attaches `event_pages.<domain>` (`{total, has_more, next_cursor}`). |

### Event pagination endpoint

`GET /api/patients/{patient}/events` accepts `domain` (required: one of the six event domains), `limit` (default `300`, clamped `1`..`500`), and optional `cursor` (opaque encrypted string returned by `next_cursor`), returning `{data: ClinicalEvent[], meta: {total, has_more, next_cursor}}`.

## Method

### Server keyset pagination (`PatientEventService::page`)

Each domain is ordered deterministically by `(coalesce(event_date, created_at) DESC, id DESC)`. When a cursor is supplied, `PatientEventService` decrypts it with Laravel `Crypt::decryptString`, verifies that its `patient_id` and `domain` match the current request (returning HTTP 422 on tampering or mismatch), and applies a strict keyset predicate `(sort_date, id) < (cursor_date, cursor_id)`. Fetching `limit + 1` rows determines `has_more`.

### Client timeline construction (`buildTimeline`, `hasEnded`, `isCurrent`, `timelineBounds`, `timelineTicks`)

`frontend/src/features/patient-profile/utils/timeline.ts` and `events.ts` transform loaded dated events into six ordered domain groups (`condition`, `medication`, `procedure`, `visit`, `measurement`, `observation`):

```text
Ended status check (hasEnded):
  ENDED = {"resolved", "completed", "discontinued", "stopped", "inactive", "remission"}
  hasEnded(event) = (lowercase(event.type_name) in ENDED)

Current status check (isCurrent, used on Summary):
  if hasEnded(event) and event.end_date is null -> false (counts as past)
  else -> (event.end_date is null or dateMs(event.end_date) >= now)

Row layout in buildTimeline(events, now):
  - condition, medication, procedure: one named row per distinct concept_name,
    sorted by earliest mark start ascending.
    For condition and medication:
      running = not hasEnded(event)
      end = dateMs(end_date)       if end_date present
            max(now, start)        if end_date absent and running
            null                   if end_date absent and not running (drawn on start day only)
      open = running and (end_date is null)
  - visit, measurement, observation: one shared row per domain with one mark per UTC day
    (floor(dateMs(start_date) / 86_400_000)); visit marks span to max(end_date) on that day.

Axis bounds and ticks:
  timelineBounds enforces at least a 30-day span: min = min(earliest_start, max - 30 days).
  timelineTicks picks the smallest month step in [1, 2, 3, 6, 12, 24, 60, 120] (fallback 240)
  with months / step <= 10, omitting ticks in the final 4% of the axis width.
  At narrower desktop widths, the chart labels a subset of those ticks so neighboring
  dates stay readable. The grid and event positions use the full time axis.
  Pan buttons shift the active window end by 50% of the visible span.
```

### Worked example

Executed against `frontend/src/features/patient-profile/utils/events.ts` (`hasEnded`, `isCurrent`) and `timeline.ts` (`buildTimeline`) via Node (`typescript.transpileModule`, reference time `2026-03-01`):

```text
Inputs:
  1. condition "Hypertension" (type_name = "active",   start = 2025-01-01, end = null)
  2. condition "Pneumonia"    (type_name = "resolved", start = 2025-06-01, end = null)
  3. measurement "Hemoglobin" (start = 2025-06-01)
  4. measurement "Creatinine" (start = 2025-06-01)

Results:
  Hypertension -> hasEnded = false, isCurrent = true,  timeline mark open = true  (bar to 2026-03-01)
  Pneumonia    -> hasEnded = true,  isCurrent = false, timeline mark open = false, end = null (point mark)
  measurement  -> 1 shared row containing 1 daily mark for 2025-06-01 holding both events (n = 2)
```

## Interpretation

- On `Summary`, `Problems` and `Medications` separate records using `isCurrent`: an entry marked `resolved`, `completed`, `discontinued`, `stopped`, `inactive`, or `remission` without an `end_date` is placed under `Past` rather than `current`, and renders as a single-day mark on `Timeline` instead of an open bar extending to today.
- On `All records`, client display reveals 100 rows at a time (`Show N more`) over loaded pages, while `PartialEventsNotice` indicates when additional older pages remain on the server.
- Domain counts in the patient record navigation list (`Labs and vitals`, `Visits`, `Notes`, `Imaging`, `Genomics`) come from `GET /api/patients/{patient}/stats` and represent complete server totals even when only the first 300 events per domain are loaded.

## Limits

- `buildTimeline` skips events whose `start_date` is missing or unparseable (`Number.isNaN(dateMs(start_date))`).
- `Timeline` and `All records` operate on loaded pages; until older pages are fetched via the load-older notice, marks and client search cover only loaded events.
- `event_limit` is rejected unless `records_only = true`, preventing paginated requests from returning bulky FHIR or OMOP wrapper arrays.

## Access and audit

`GET /api/patients/{patient}/profile`, `GET /api/patients/{patient}/events`, and `GET /api/patients/{patient}/stats` require `auth:sanctum`, `RequireAssignedAccount`, and `throttle:api` (300 requests per minute per authenticated user), and are audited by `audit.phi:patients` (`LogPhiAccess`, `phi.access`).

Related capabilities: [Patient roster](/handbook/patient-roster), [Eras and visits](/handbook/eras-and-visits), [Laboratory trends](/handbook/laboratory-trends), [Record export](/handbook/record-export).

## Implementation sources

- `frontend/src/features/patient-profile/utils/timeline.ts` (`TIMELINE_DOMAINS`, `buildTimeline`, `timelineBounds`, `timelineTicks`)
- `frontend/src/features/patient-profile/utils/events.ts` (`hasEnded`, `isCurrent`, `eventValue`, `eventDates`, `dateMs`)
- `frontend/src/features/patient-profile/components/PatientTimeline.tsx` (`PatientTimeline`)
- `frontend/src/features/patient-profile/components/PatientRecord.tsx` (`PatientRecord`, `VIEW_LABELS`)
- `frontend/src/features/patient-profile/components/record/RecordSummary.tsx` (`RecordSummary`, `EventSection`)
- `frontend/src/features/patient-profile/components/record/RecordList.tsx` (`RecordList`)
- `backend/app/Services/PatientEventService.php` (`page`, `decodeCursor`, `encodeCursor`)
- `backend/app/Http/Controllers/PatientController.php` (`profile`), `backend/app/Http/Controllers/PatientEventController.php` (`index`)
