---
id: navigation-and-search
title: Navigation and search
section: Orientation
order: 30
status: available
summary: Describes Aurora's left navigation structure, live workload badges, and interleaved global search across patients, cases, and sessions.
---

## Purpose

Navigation and search let clinicians move directly between patient records, case review workflows, evidence tools, reference documentation, and administration screens, and locate any roster patient, accessible case, or board session by partial text query.

## Using it

1. Use the top bar to return to `Today`, `Patients` or `Cases`. Use the left navigation for the full list of destinations available to your account. `Collapse navigation` makes more room for the record. Use `Expand navigation` to restore the labels. The browser remembers this choice.
2. Check the counts beside `Sessions`, `Decisions`, `Reanalysis alerts` and `Rare disease`. At the bottom of the workspace, check the update status. If live updates pause, reopen the record and check for recent changes before acting.
3. Use `Settings` at the bottom of the left navigation to manage your profile, account security, appearance, Abby and notifications. The top bar also has a theme switch, the notifications bell and `Ask Abby` (`Ctrl+Shift+A`).
4. Select `Search` or press `Ctrl+K` (`Command+K` on Mac). Enter at least two characters for live patient, case and session results. You can also find destinations, handbook pages and actions such as `Ask Abby`.
5. Use the arrow keys to move between matches. Check the result type, name and Aurora ID before pressing `Enter`. The palette accepts a medical record number (MRN) as a search term but keeps it out of the results. Verify the MRN in the record header before acting. Press `Escape` to cancel a search. If the records search fails, use `Retry`.

## Data

### Navigation groups

| Sidebar group | Destinations | Visibility |
|---|---|---|
| `Work` | `Today` (`/`), `Patients` (`/profiles`), `Commons` (`/commons`), `Calendar` (`/calendar`) | All authenticated users |
| `Case review` | `Cases` (`/cases`), `Sessions` (`/sessions`), `Decisions` (`/decisions`) | All authenticated users |
| `Evidence` | `Genomics` (`/genomics`), `Variant analysis` (`/genomics/analysis`), `Molecular board` (`/genomics/tumor-board`), `Reanalysis alerts` (`/kb-alerts`), `Imaging` (`/imaging`), `Rare disease` (`/rare-disease`), `Similar patients` (`/similarity`), `Copilot` (`/copilot`) | All authenticated users |
| `Reference` | `Capabilities` (`/capabilities`), `Handbook` (`/handbook`) | All authenticated users |
| `Administration` | `Admin overview` (`/admin`), `Users` (`/admin/users`), `Roles and permissions` (`/admin/roles`), `Audit log` (`/admin/user-audit`), `Sign-in providers` (`/admin/auth-providers`), `AI providers` (`/admin/ai-providers`), `System health` (`/admin/system-health`) | Admin users; `Roles and permissions`, `Sign-in providers`, and `AI providers` require `super-admin` |

### Global search inputs and outputs

`GET /api/search` accepts `q` (required string, 2 to 120 characters) and optional `limit` (integer, 1 to 20, default `8`). It queries three tables:

- `clinical.patients` (filtered by `rosterVisible`): case-insensitive substring match (`ILIKE`) against `concat_ws(' ', first_name, last_name)` or `mrn`, ordered by `last_name ASC, id ASC`.
- `app.cases` (filtered by `ClinicalCase::accessibleTo($user)`): case-insensitive substring match against `title`, ordered by `updated_at DESC, id ASC`.
- `app.sessions`: case-insensitive substring match against `title`, ordered by `scheduled_at DESC, id ASC`.

Wildcard characters (`\`, `%`, `_`) in `q` are escaped with `addcslashes` before building the `ILIKE` pattern. Each result returns `type` (`patient`, `clinical`, or `session`), `id`, `title`, `subtitle`, and `url`.

## Method

To prevent a high-frequency patient surname from crowding out matching cases or sessions, `SearchController::index` fetches up to `limit` rows from each of the three sources and interleaves them round-robin by index `i = 0, 1, ...` in the fixed order `[patients, cases, sessions]` until `limit` results are collected:

```text
Symbols:
  L = requested limit (1..20, default 8)
  P, C, S = ordered match lists for patients, cases, sessions (each length <= L)
  R = output list (initially empty)

Interleaving loop:
  for i = 0 to L - 1:
    for list in [P, C, S]:
      if i < length(list):
        append list[i] to R
      if length(R) = L:
        stop
```

Responses carry `Cache-Control: private, no-store` so search results containing patient names are not stored in shared caches.

### Worked example

Suppose `limit = 5` and a query matches 4 patients (`P0, P1, P2, P3`), 2 cases (`C0, C1`), and 1 session (`S0`):

```text
i = 0: append P0, C0, S0   (R length = 3)
i = 1: append P1, C1       (R length = 5 -> stop)

Result order: [P0, C0, S0, P1, C1]
```

Even though four patients matched, both matching cases and the matching session appear within the top five results.

## Interpretation

A missing patient in global search does not guarantee absence from the database: bulk TCIA imaging patients (`source_type = 'tcia'`) are excluded by `rosterVisible`, and cases the signed-in user cannot access are omitted by `accessibleTo`.

## Limits

- Global server search (`/api/search`) queries only patient names and MRNs, case titles, and session titles; client-side command palette filtering also matches navigation destinations, `Actions`, and `Handbook` titles and summaries (lazy-loaded on first open, with a 300 ms debounce on live `/api/search?q=...&limit=8` requests), but does not search clinical notes, genomic variants, imaging descriptions, or Commons messages.
- Queries shorter than 2 characters are rejected by server validation.
- Maximum returned results per query is 20 (`limit <= 20`).
- `Session` search is not filtered by participant membership.

## Access and audit

`GET /api/search` requires `auth:sanctum`, `RequireAssignedAccount`, and `throttle:api` (300 requests per minute per authenticated user). Successful responses (Hypertext Transfer Protocol (HTTP) status below 400) are logged by `audit.phi:search` (`LogPhiAccess`) to `app.user_audit_logs` as `phi.access` with `feature = search`.

Related capabilities: [Overview](/handbook/overview), [Patient roster](/handbook/patient-roster), [Cases](/handbook/cases), [Sessions](/handbook/sessions), [Calendar](/handbook/calendar).

## Implementation sources

- `backend/app/Http/Controllers/SearchController.php` (`index`)
- `backend/app/Models/Clinical/ClinicalPatient.php` (`scopeRosterVisible`)
- `backend/routes/api.php` (Dashboard search route), `backend/app/Http/Middleware/LogPhiAccess.php`
- `frontend/src/config/navigation.ts` (`navGroups`, `settingsItem`, `isNavItemActive`, `findNavItem`)
- `frontend/src/components/layout/CommandPalette.tsx` (`CommandPalette`)
