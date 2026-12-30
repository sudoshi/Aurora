---
id: overview
title: Overview
section: Orientation
order: 10
route: /
status: available
summary: Introduces Aurora's clinical case intelligence workspace, the Today overview screen, and how its clinical, genomic, imaging, and review domains connect.
---

## Purpose

Aurora is a clinical case intelligence application for multidisciplinary case review across oncology, rare disease, surgical, and complex medical care. It brings longitudinal patient records, genomic variants, longitudinal imaging, case review boards, decision voting, and team collaboration into one workspace.

The `Today` workspace home at `/` aggregates open work for the signed-in clinician in a single read request so reviewers can see upcoming sessions, pending votes, open patient tasks, and open decision follow-ups without querying each patient individually.

## Using it

1. Sign in with your assigned account to open the `Today` screen.
2. Check the nine clickable workspace totals (`Patients`, `Open cases`, `Upcoming sessions`, `Decisions awaiting you`, `Open flags`, `Reanalysis alerts`, `Open odysseys`, `Variants`, and `Imaging studies`) or click `Schedule session` / `New case` in the page header.
3. Inspect `Records for all N patients` (the merged activity spectrum across the curated roster) and click any record lane to filter `Patients` to patients with records in that lane.
4. Review `Open clinical questions` (up to 10 open patient cases sorted by urgency: `emergent`, then `urgent`, then `routine`).
5. Review `Sessions`, `Awaiting your vote`, and `Tasks and follow-up` (tasks and decision follow-ups merged and sorted soonest due first) and select any row to open the session, decision, case, or patient record.
6. Use the permanent left sidebar (`Work`, `Case review`, `Evidence`, `Reference`, and `Administration`) or press `Ctrl+K` to jump anywhere in Aurora.

## Data

`GET /api/workspace/overview` (`WorkspaceOverviewService::overview`) reads aggregate counts and up to 8 rows per queue (`LIST_LIMIT = 8`) for the signed-in user:

| Queue or metric | Source tables | Filter and ordering |
|---|---|---|
| `counts.patients` | `clinical.patients` | Curated roster (`source_type != 'tcia'` or `source_type IS NULL`). |
| `counts.open_cases` | `app.cases` | Cases accessible to the user with `status` in `draft`, `active`, or `in_review`. |
| `counts.upcoming_sessions` and `sessions` | `app.sessions` | `status` in `scheduled` or `live` and `scheduled_at >= now - 12 hours`, ordered by `scheduled_at` ascending (limit 8). |
| `counts.open_decisions` | `app.decisions` | Decisions visible to the user with `status` in `proposed` or `under_review`. |
| `counts.needs_my_vote` and `votes_needed` | `app.decisions`, `app.decision_votes`, `app.case_team_members` | Open visible decisions without a vote from the current user, excluding cases where a non-admin user holds `role = 'observer'`, ordered by newest first (limit 8). |
| `counts.open_tasks` and `tasks` | `app.patient_tasks`, `clinical.patients` | `status` not in `completed` or `cancelled`, ordered by `due_date ASC NULLS LAST, id ASC` (limit 8). |
| `counts.open_follow_ups` and `follow_ups` | `app.follow_ups`, `app.decisions` | Follow-ups linked to accessible cases with `status` not in `completed` or `cancelled`, ordered by `due_date ASC NULLS LAST, id ASC` (limit 8). |
| `counts.new_alerts` | `clinical.kb_change_alerts` | Knowledge-base reanalysis alerts with `status = 'new'`. |
| `counts.open_odysseys` | `app.diagnostic_odysseys` | Non-deleted rows with `status` not in `closed` or `diagnosed`. |
| `counts.variants`, `counts.imaging_studies`, `counts.open_flags` | `clinical.genomic_variants`, `clinical.imaging_studies`, `app.patient_flags` | Total variant count, total imaging study count, and unresolved flag count (`resolved_at IS NULL`). |

A separate dashboard endpoint (`GET /api/dashboard/stats`) returns aggregate counts (`total_patients`, `total_cases`, `active_cases`, `active_users` who signed in within 7 days, `total_users`, `pending_decisions`), the 20 most recent accessible cases, and database and cache health checks.

## Interpretation

Counts on `Today` reflect two visibility scopes. Case, decision, vote, and follow-up counts are filtered to cases accessible to the signed-in user. Patient, task, flag, variant, imaging study, diagnostic odyssey, and reanalysis alert counts are workspace-wide across Aurora's open clinical workspace.

Upcoming sessions include meetings scheduled up to 12 hours in the past so a running or recently started board stays visible until ended or cancelled.

## Limits

- Each action queue (`sessions`, `votes_needed`, `tasks`, `follow_ups`) returns at most 8 records on `Today`; clinicians must open the corresponding module to view complete lists.
- `tasks`, `open_flags`, `open_odysseys`, and `new_alerts` are not filtered by assignee or case membership on the overview endpoint.
- `GET /api/dashboard/stats` counts all `app.cases` rows for `total_cases` and `active_cases`, while scoping `recent_cases` to accessible cases and `pending_decisions` (`Decision::visibleTo($user)`) strictly to decisions the signed-in reader may see.

## Access and audit

`GET /api/workspace/overview`, `GET /api/workspace/patients`, and `GET /api/dashboard/stats` require `auth:sanctum`, `RequireAssignedAccount`, and `throttle:api` (300 requests per minute per authenticated user). All three routes are audited by `audit.phi:dashboard` (`LogPhiAccess`), recording `phi.access` in `app.user_audit_logs` on responses with Hypertext Transfer Protocol (HTTP) status below 400.

Related capabilities: [Synthetic data and intended use](/handbook/synthetic-data-and-intended-use), [Navigation and search](/handbook/navigation-and-search), [Patient roster](/handbook/patient-roster), [Cases](/handbook/cases).

## Implementation sources

- `backend/app/Services/WorkspaceOverviewService.php` (`overview`, `patients`, `upcomingSessions`)
- `backend/app/Http/Controllers/WorkspaceController.php` (`overview`, `patients`)
- `backend/app/Http/Controllers/DashboardController.php` (`stats`)
- `backend/routes/api.php` (Dashboard and workspace route group)
- `backend/app/Http/Middleware/LogPhiAccess.php` (`LogPhiAccess`)
- `backend/app/Http/Middleware/RequireAssignedAccount.php` (`RequireAssignedAccount`)
- `frontend/src/config/navigation.ts` (`navGroups`, `settingsItem`)
- `frontend/src/features/dashboard/pages/DashboardPage.tsx` (`DashboardPage`, `Figures`, `Questions`, `Sessions`, `Votes`, `DueList`)
- `frontend/src/components/charts/spectrum.ts` (`mergeActivity`, `buildSpectrum`, `density`)
