# Patient profile payload

`GET /api/patients/{id}/profile` defaults to the complete history, with 50 notes per page. The web application opts into smaller, explicitly paged responses. This page records how large the response gets, what the web client does with it, and how to bound it without losing data.

## Measurements

Measured on 2026-12-29 with synthetic rows on PostgreSQL 17, one request at a time, inside the test process. Times are the range of two runs on a shared machine and include no network or web server. The three sizes are assumptions, not observed patients.

| History | Rows sent | JSON | Server time | Peak PHP memory |
|---|---:|---:|---:|---:|
| Typical: 300 measurements, 80 variants, 40 visits | 596 | 0.32 MB | 41 to 67 ms | 1 MB |
| Long: 10,000 measurements, 2,000 variants, 800 visits | 14,910 | 5.1 MB | 0.85 to 1.15 s | 35 MB |
| Very long: 50,000 measurements, 20,000 variants, 2,000 visits | 78,500 | 28.7 MB | 4.5 to 8.3 s | 171 MB |

- Measurements (about 300 bytes a row) and variants (about 550) make up 91% of the very long response. Loading them takes 3.8 s and 1.3 s. One page of 500 measurements takes 3 ms.
- With `CLINICAL_DATA_ADAPTER=fhir` or `omop`, each row also carries a standards projection. The long history is then 14.0 MB or 11.2 MB. The very long one is 77 MB or 61 MB, and with `fhir` it exceeds the beta's 512 MB PHP limit and fails.
- Compression ratios are not listed because synthetic rows repeat far more than real ones.

The previous Visits view compared every event with every visit and parsed dates repeatedly. That cost 2.3 s for 12,300 events and 32 s for 57,000 in Node. The new grouping algorithm parses dates once and uses indexed interval lookup. The 57,000-event test has a two-second budget. It also checks overlapping visits, ties and missing admission dates.

### Lighter requests

Two optional parameters reduce the response. Without them it stays complete.

- `sections` lists the sections to return, separated by commas. The patient is always included and other sections are absent, so a client cannot mistake them for empty ones. An empty list or an unknown name returns 422.
- `records_only=1` leaves out the FHIR or OMOP projection. The response is then the same as with the `manual` adapter.

| History | Complete | Profile page | Copilot | Complete, `fhir` | Profile page, `fhir` |
|---|---:|---:|---:|---:|---:|
| Typical | 0.32 MB | 0.15 MB | 0.01 MB | 0.65 MB | 0.15 MB |
| Long | 5.1 MB | 3.9 MB | 0.09 MB | 14.0 MB | 3.9 MB |
| Very long | 28.7 MB | 17.6 MB | 0.24 MB | 77 MB | 17.6 MB |

Profile page means `records_only=1` with conditions, medications, procedures, measurements, observations, visits and imaging. Copilot means `records_only=1` with conditions and medications. The profile and case pages also use the event limit below. Copilot requests its two sections without that limit.

Section selection alone still takes 171 MB of PHP memory for the very long history. During integrated checks the same fixture took 9.2 s under load. The first page with a 300-event limit took 350 ms and 6 MB in that run.

### Event pages

`event_limit` (1 to 500, with `records_only=1`) limits each requested event section to its newest events. The profile then contains `event_pages`, which gives `total`, `has_more` and `next_cursor` for each domain: `condition`, `medication`, `procedure`, `measurement`, `observation` or `visit`. Imaging and genomics stay complete, and notes keep their own pages.

`GET /api/patients/{id}/events?domain=measurement&limit=300&cursor=…` returns the following pages.

- The order is newest first, events without a date last, then the highest `id`. A medication without a start date counts from the day it was recorded, as in the profile.
- The cursor continues after the last event sent, so new events neither repeat nor shift the following pages. They appear after a reload from the first page. If someone changes the date of an event while a client is paging, that event can be missed or repeated.
- The cursor is encrypted because it holds a clinical date and URLs end up in access logs. It works only for the same patient and domain. Otherwise the answer is 422, and the client starts again from the first page.

With a limit of 300, the profile page needs 0.57 MB and 0.12 s for the long history, and 1.0 MB, 0.25 s and 6 MB of PHP memory for the very long one. A page of measurements took 115 ms at most. **Loading all 50,000 measurements in pages took 101 requests and 6.8 s**, longer than the complete profile, so no view should load every page by default.

### CSV export

`GET /api/patients/{id}/events.csv?domain=all` returns every event, or those of one domain, with the same columns and values as the export in the browser. 58,300 events (4.4 MB) took 0.6 s, with 0.4 MB of PHP memory and 15 MB more in the process.

- One statement reads all rows before the response starts. A database error is therefore an error response, not a file that is cut short.
- Text that a spreadsheet would run as a formula starts with an apostrophe, for example `'=1+1`. This also applies to results such as `+++`. Numbers, including negative ones, are unchanged.
- Text is quoted where needed, so commas and line breaks no longer shift columns.

## Browser behavior

The profile and case views request 300 entries per event domain and set `records_only=1`. Both show the number loaded and total when a history is incomplete. The briefing, timeline, list, lab trends and visit groups reflect the loaded records. Use **Load older** to include earlier events. Stats provide the Imaging and Genomics tab counts. Notes and the variant table have separate queries. Copilot requests only the patient, conditions and medications.

**List → Export CSV** authenticates the full-domain download even while earlier pages remain unloaded. Export failure produces an alert. The client never substitutes an incomplete local export. The [long-history browser test](../../e2e/tests/long-history.spec.ts) confirms a 300-record view downloads all 327 rows from the fixture, then fetches and displays the remaining 27.

Very large, unpaged requests can still exceed the server budget, particularly with standards projections. Use the scoped requests above. A full-history lab trend with no paging would require a separate aggregate endpoint.

## Tests

`backend/tests/Performance/PatientProfilePayloadTest.php` checks that a typical history comes back complete, that notes report their total, and that no row grows by more than about a third. `backend/tests/Feature/Api/PatientProfileSectionsTest.php` covers `sections` and `records_only` with all three adapters, and `PatientEventsTest.php` covers event pages and the export. It has no time limits, so slow CI machines do not fail it.

To print the table for the long histories, run this in `backend` against a disposable `aurora_test` database. The test empties the database it uses.

```bash
PROFILE_PAYLOAD_REPORT=1 php -d memory_limit=3G vendor/bin/pest tests/Performance
```
