---
id: sessions
title: Sessions
section: Case review
order: 220
route: /sessions
status: available
summary: Schedules and runs multidisciplinary board sessions with ordered case agendas, presenter assignments, participant attendance, and case-scoped visibility.
---

## Purpose

Sessions coordinate scheduled and live multidisciplinary meetings (such as tumor boards, surgical planning conferences, and grand rounds). Each session carries an ordered agenda of clinical cases, presenter and time-allotment assignments, and a participant attendance roster while preserving per-case access controls.

## Using it

1. Open `Sessions` from the `Case review` group in the left sidebar.
2. Filter by session type (`All types` or a specific type chip) and browse `Upcoming` and `Past` sections.
3. Click `Schedule session`, enter a title, future scheduled timestamp, duration (5 to 480 minutes), and session type (`tumor_board`, `mdc`, `surgical_planning`, `grand_rounds`, or `ad_hoc`), and submit.
4. Open a session to add accessible cases, assign presenters and time allotments, or reorder the agenda. In `Decisions`, choose `Propose decision`. The case being presented or the only available case is preselected. Otherwise, choose a case. Verify the case and patient identifiers before typing. Editing a draft locks its case. Use `Cancel` to discard the draft and start again for another case. To review an existing decision, select its row and check the linked case and patient again before voting.
5. In `Participants`, click `Invite` to search active colleagues by name (`Person`) and assign a `Role` (`moderator`, `presenter`, `reviewer`, or `observer`), or join and leave the session yourself.
6. If you created the session or are an administrator, click `Start session` to go `live`, update agenda item discussion status (`pending`, `presenting`, `discussed`, or `skipped`), and click `End session` or `Cancel session` when complete.

## Data

### Session and agenda tables

| Table | Key columns | Constraints / values |
|---|---|---|
| `app.clinical_sessions` (`Session`) | `title`, `description`, `scheduled_at`, `duration_minutes`, `session_type`, `status`, `created_by`, `started_at`, `ended_at`, `notes` | `status`: `scheduled`, `live`, `completed`, `cancelled`. `session_type`: `tumor_board`, `mdc`, `surgical_planning`, `grand_rounds`, `ad_hoc`. `duration_minutes`: `5` to `480`. |
| `app.session_cases` (`SessionCase`) | `session_id`, `case_id`, `order`, `presenter_id`, `time_allotted_minutes`, `status` | Unique `(session_id, case_id)`. `time_allotted_minutes`: `1` to `120`. `status`: `pending`, `presenting`, `discussed`, `skipped`. |
| `app.session_participants` (`SessionParticipant`) | `session_id`, `user_id`, `role`, `joined_at`, `left_at` | `role`: `moderator`, `presenter`, `reviewer`, `observer`. Invitation sets `joined_at = null`; joining sets `joined_at = now()`; leaving or removal sets `left_at = now()`. |

## Method

### Listing order and lifecycle state transitions

`SessionController::index` orders meetings with `live` first (`0`), `scheduled` second (`1`), and `completed`/`cancelled` last (`2`), then by `scheduled_at ASC`, paginating 20 per page by default (max 100).

Session lifecycle transitions use atomic conditional updates so concurrent requests cannot double-transition:

```text
scheduled -> live       (POST /sessions/{session}/start; sets started_at = now)
scheduled -> cancelled  (POST /sessions/{session}/cancel; preserves agenda and history)
live      -> completed  (POST /sessions/{session}/end; sets ended_at = now)
```

Agenda edits (`addCase`, `reorderCases`, `updateCase`, `removeCase`) and participant enrollment (`invite`, `join`, `removeParticipant`) are permitted only while `status` is `scheduled` or `live`.

### Atomic agenda reordering and attendance preservation

`reorderCases` locks the session row and all its `SessionCase` rows inside a database transaction, requires `case_ids` (clinical case identifiers, not agenda row identifiers, max 500) to contain every case currently on the agenda exactly once, and assigns `order = 1..N`.

`enroll` locks the session row inside a transaction. An invited user (`joined_at = null, left_at = null`) who subsequently calls `join` preserves their invited `role` and sets `joined_at = now()`. Calling `removeParticipant` or `leave` sets `left_at = now()` rather than deleting the row, preserving attendance history. The `Invite` dialog looks up active colleagues via `GET /api/people?q=<query>` (`PeopleController::index`, 2 to 80 characters, up to 15 `{id, name}` rows excluding the caller, requiring no case or administrator role), while submitting `POST /api/sessions/{session}/invite` remains gated by `SessionPolicy::manage`.

### Case-level redaction inside open sessions

Because any authenticated user can view and join a session, `SessionController::show` iterates over every `SessionCase` and nulls out the `clinicalCase` relation whenever the requesting user fails `CasePolicy::view` for that case.

## Interpretation

Participant roles (`moderator`, `presenter`, `reviewer`, `observer`) are meeting labels, not authorization grants. Because any authenticated user can self-select a role on `POST /api/sessions/{session}/join`, `SessionPolicy::manage` intentionally ignores participant roles and grants management authority exclusively to the session creator (`created_by`) and administrators (`admin` or `super-admin`).

## Limits

- `POST /api/sessions` requires `scheduled_at` strictly in the future (`after:now`), so retroactive sessions cannot be created directly via API (though `update` accepts any date).
- Ending a session (`completed`) does not automatically mark remaining `pending` agenda items as `discussed` or `skipped`, nor does it close open participant `left_at` timestamps.
- The shared [Calendar](/handbook/calendar) holds teaching, research, administrative, and other workspace dates outside board meetings and is not synchronized with `app.clinical_sessions`.

## Access and audit

All session routes require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), and `audit.phi:sessions` (`LogPhiAccess`).

| Operation | Authorization rule | Audit action |
|---|---|---|
| List, view, create, join, leave (`GET/POST /api/sessions*`, `join`, `leave`) | Any authenticated active user (case payloads redacted per `CasePolicy::view`) | `phi.access` / `phi.write` |
| Add case (`POST /api/sessions/{session}/cases`) | `CasePolicy::view` on the submitted case | `phi.write` |
| Remove case (`DELETE /api/sessions/{session}/cases/{sessionCase}`) | `CasePolicy::view` on the case OR `SessionPolicy::manage` | `phi.write` |
| Update, delete, start, end, cancel, reorder, update case, invite, remove participant | `SessionPolicy::manage` (`created_by` or `admin`/`super-admin`) | `phi.write` |
| Colleague search (`GET /api/people?q=`) | Any authenticated active user (`throttle:60,1`, returns `id` and `name` only) | None (`throttle:60,1` only) |

Related capabilities: [Cases](/handbook/cases), [Decisions and voting](/handbook/decisions-and-voting), [Calendar](/handbook/calendar), [Overview](/handbook/overview).

## Implementation sources

- `backend/app/Http/Controllers/SessionController.php` (`index`, `store`, `show`, `update`, `destroy`, `start`, `cancel`, `end`, `reorderCases`, `addCase`, `updateCase`, `removeCase`, `invite`, `removeParticipant`, `join`, `leave`, `enroll`)
- `backend/app/Http/Controllers/PeopleController.php` (`PeopleController`, `index`)
- `backend/app/Policies/SessionPolicy.php` (`manage`)
- `backend/app/Http/Controllers/EventController.php` (`index`, `show`)
- `backend/routes/api.php` (Sessions, events, and people route groups)
- `frontend/src/features/collaboration/pages/SessionListPage.tsx` (`SessionListPage`, `SessionRows`)
- `frontend/src/features/collaboration/pages/SessionDetailPage.tsx` (`SessionDetailPage`)
- `frontend/src/features/collaboration/components/SessionActions.tsx` (`SessionActions`)
- `frontend/src/features/collaboration/components/SessionAgenda.tsx` (`SessionAgenda`)
- `frontend/src/features/collaboration/components/SessionParticipants.tsx` (`SessionParticipants`, `InviteDialog`)
- `frontend/src/features/collaboration/components/SessionDecisionLog.tsx` (`SessionDecisionLog`)
- `frontend/src/features/collaboration/hooks/usePeopleSearch.ts` (`usePeopleSearch`)
