---
id: calendar
title: Calendar
section: Collaboration
order: 840
route: /calendar
status: available
summary: Shared workspace calendar for teaching, research, administrative, and clinical dates outside board sessions, with creator and admin editing.
---

## Purpose

Calendar provides a shared schedule for teaching conferences, research meetings, administrative deadlines, and other workspace-wide dates that sit outside multidisciplinary board sessions. Every signed-in user reads the same shared schedule, while edits and deletions remain restricted to the person who added each entry and to administrators.

## Using it

1. Open `Calendar` from the `Work` group in the left sidebar.
2. Switch between `Upcoming` (soonest dates first) and `Past` (most recent past dates first), filter by `Category` (`All categories`, `Clinical`, `Educational`, `Research`, or `Administrative`), or search by title, details, or location under `Search the calendar`.
3. Click `Add entry` to open `Add to calendar`; enter `Title`, `Date and time`, `Length in minutes` (1 to 1,440), `Location`, `Category`, and optional `Details (optional)` without including patient names or identifiers.
4. Optionally search active colleagues under `Add a person (optional)`, enter a free-text `Role` beside any added person, or click `Remove` before submitting `Add entry`.
5. On an entry you added (or on any entry if you are an administrator), click the edit button to open `Edit calendar entry` and save changes with `Save entry`.
6. To permanently remove an entry you added (or any entry as an administrator), click the delete button and confirm `Delete` in `Delete this entry?`.

## Data

Calendar entries and their associations live in PostgreSQL tables under the `dev` schema (`2026_03_09_000003_create_dev_tables.php` and `2026_12_29_232000_add_owner_to_events.php`):

| Table | Key columns | Constraints / values |
|---|---|---|
| `dev.events` (`Event`) | `title`, `time`, `duration`, `location`, `category`, `description`, `team`, `related_items`, `created_by` | `title`, `location`, `category`: required string, max 255 characters on create (`sometimes` on update). `duration`: integer `1` to `1,440` minutes. `description`: optional, max 5,000 characters. `created_by`: nullable foreign key to `app.users` with `nullOnDelete`. Indexed on `time` and `category`. |
| `dev.event_team_members` | `event_id`, `user_id`, `role` | Unique `(event_id, user_id)`; cascades on event delete. `user_id` validated as distinct existing `app.users.id`; `role` optional string, max 255 characters. |
| `dev.event_patients` | `event_id`, `patient_id` | Unique `(event_id, patient_id)`; cascades on event or patient delete. `patient_id` validated against legacy `dev.patients.id` (API only). |

`EventService::RELATIONS` eager-loads `teamMembers:id,name`, `patients`, and `creator:id,name` on list, create, update, and upcoming responses so user contact and sign-in fields are not exposed. `EventController::show` formats `team_members` as `{name, role}` and `patients` as `{id, name, condition, status}`.

## Method

### Listing, filtering, and upcoming queries

`GET /api/events` (`EventController::index` -> `EventService::list`) accepts optional `search`, `start_date`, `end_date`, `category`, `order` (`asc` or `desc`, defaulting to `desc`), and `per_page` (default `15`, clamped to at most `100`):

- `search` matches case-insensitive substrings (`ILIKE`) across `title`, `description`, and `location`.
- `start_date` filters `time >= start_date`; `end_date` filters `time <= end_date`; `category` filters exact equality.
- Rows are ordered by `time` in the chosen direction, with `id` in the same direction as tiebreaker.

In the browser (`CalendarPage`), `Upcoming` queries `start_date = now` (captured when the page opens) with `order = asc` (soonest first), `Past` queries `end_date = now` with `order = desc`, search input is debounced by 250 ms, and pages request `per_page = 50`.

A separate endpoint, `GET /api/events/upcoming` (`EventController::upcoming` -> `EventService::getUpcoming`), returns non-paginated events where `time >= now()` ordered by `time ASC`, capped at `limit` (default `5`, maximum `20`).

### Ownership, updates, and permanent deletion

- On create (`POST /api/events`, `EventController::store`), Aurora stamps `created_by = $request->user()->id`, inserts the `dev.events` row, attaches each `{user_id, role}` in `dev.event_team_members`, and syncs any API-supplied `patient_ids` into `dev.event_patients`.
- On update (`PUT` / `PATCH /api/events/{event}`) and delete (`DELETE /api/events/{event}`), `EventController` authorizes `EventPolicy::manage`:

```text
EventPolicy::manage(user, event):
  allow if event.created_by == user.id
        or user has role "admin" or "super-admin"
  otherwise reject with HTTP 403
```

- When `team_members` is supplied on update, `EventService::update` replaces the pivot rows via `sync`.
- Deleting an event calls `$event->delete()` without soft deletes, permanently removing the event and cascading to `dev.event_team_members` and `dev.event_patients`.

## Interpretation

Calendar entries are visible to every active signed-in user in the workspace and are distinct from multidisciplinary board meetings in [Sessions](/handbook/sessions). Entries created before `created_by` existed (or whose creator account was later deleted) show no `Added by` line and can be changed only by an administrator.

## Limits

- **No PHI audit middleware on calendar routes.** `/api/events*` endpoints do not run `audit.phi:*` (`LogPhiAccess`), so entries must not contain protected health information (PHI), patient names, or patient identifiers.
- **Patients can be linked only through the API to the legacy `dev.patients` table.** `StoreEventRequest` and `UpdateEventRequest` validate `patient_ids.*` against `dev.patients.id` rather than `clinical.patients`. The browser form (`EventForm`) offers no patient picker, while `EventRow` renders linked patient names when present on existing records.
- **Entries predating `created_by` are administrator-only.** Rows with `created_by = null` (from before migration `2026_12_29_232000_add_owner_to_events.php` or after creator deletion via `nullOnDelete`) fail `$event->created_by === $user->id` and can be edited or deleted only by `admin` or `super-admin`.
- **Permanent deletion.** `Event` does not use soft deletes; deleted entries cannot be restored.
- **No notifications, recurrence, or link to Sessions.** Adding, editing, or deleting a calendar entry sends no Commons or email notifications, repeating schedules are not supported, and entries are not synchronized with `app.clinical_sessions` in [Sessions](/handbook/sessions).
- **Unescaped search wildcards.** `EventService::list` passes `search` into `ILIKE` without escaping `%` or `_`.

## Access and audit

All calendar endpoints require `auth:sanctum`, `RequireAssignedAccount`, and `throttle:api` (300 requests per minute per authenticated user), with no `audit.phi:*` middleware. Searching colleagues in `Add a person (optional)` uses `GET /api/people?q=` (`throttle:60,1`, returning `id` and `name` only).

| Method | Endpoint | Authorization |
|---|---|---|
| `GET` | `/api/events`, `/api/events/upcoming`, `/api/events/{event}` | Any authenticated active user |
| `POST` | `/api/events` | Any authenticated active user (sets `created_by`) |
| `PUT` / `PATCH` | `/api/events/{event}` | `EventPolicy::manage` (`created_by`, `admin`, or `super-admin`; HTTP 403 otherwise) |
| `DELETE` | `/api/events/{event}` | `EventPolicy::manage` (`created_by`, `admin`, or `super-admin`; HTTP 403 otherwise) |

Related pages: [Sessions](/handbook/sessions), [Commons channels and threads](/handbook/commons-channels-and-threads), [Navigation and search](/handbook/navigation-and-search).

## Implementation sources

- `backend/app/Http/Controllers/EventController.php` (`index`, `show`, `store`, `update`, `destroy`, `upcoming`)
- `backend/app/Services/EventService.php` (`RELATIONS`, `list`, `find`, `create`, `update`, `delete`, `getUpcoming`)
- `backend/app/Policies/EventPolicy.php` (`manage`)
- `backend/app/Http/Requests/StoreEventRequest.php` (`rules`)
- `backend/app/Http/Requests/UpdateEventRequest.php` (`rules`)
- `backend/app/Models/Event.php` (`creator`, `teamMembers`, `patients`)
- `backend/database/migrations/2026_03_09_000003_create_dev_tables.php` (`dev.events`, `dev.event_team_members`, `dev.event_patients`, `dev.patients`)
- `backend/database/migrations/2026_12_29_232000_add_owner_to_events.php` (`created_by`)
- `backend/routes/api.php` (Events route group)
- `frontend/src/features/calendar/pages/CalendarPage.tsx` (`CalendarPage`)
- `frontend/src/features/calendar/components/EventForm.tsx` (`EventForm`)
- `frontend/src/features/calendar/components/EventRow.tsx` (`EventRow`)
- `frontend/src/features/calendar/api.ts` (`useCalendarEvents`, `useSaveEvent`, `useDeleteEvent`)
- `frontend/src/features/calendar/types.ts` (`EVENT_CATEGORIES`)
- `frontend/src/config/navigation.ts` (`navGroups`)
