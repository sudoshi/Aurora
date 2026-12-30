---
id: flags-and-tasks
title: Flags and tasks
section: Patient record
order: 150
route: /profiles
status: available
summary: Attaches severity-tagged clinical flags and assignable, prioritized tasks to specific patient records and tracks resolution or completion.
---

## Purpose

Flags and tasks allow clinical reviewers to highlight specific findings on a patient chart (such as a critical laboratory value, actionable variant, or concerning scan) and track concrete follow-up actions with assignees, priorities, and due dates. Both link directly to an individual record via a structured `domain:id` reference.

## Using it

1. Open a patient record from `Patients` and open any record's action menu (`Flag for review`, `Create task`, or `Discuss`), or open `Team activity` (`Ctrl+Shift+C`) and switch between `Discussion`, `Tasks`, `Flags`, and `Decisions`.
2. To create a flag, choose a severity (`critical`, `attention`, or `informational`), enter a title and optional description, and save; open flags appear sorted by severity (`critical`, then `attention`, then `informational`) under `Flagged for review` on `Summary` and under `Flags` in `Team activity`.
3. To resolve an open flag, select `Resolve` beside the flag; Aurora records your user identity and timestamp.
4. To create a task, select `Create task` from a record's action menu, from `Tasks and follow-up` on `Summary`, or from `Tasks` in `Team activity`, then enter a title, optional assignee, due date (today or later), priority (`low`, `normal`, `high`, or `urgent`), and optional description.
5. Mark an open task or decision follow-up completed directly from `Tasks and follow-up` on `Summary` or `Tasks` in `Team activity` (sorted by due date soonest first), or update status across `pending`, `in_progress`, `completed`, and `cancelled`.
6. To remove a flag or patient task entered by mistake, click the delete icon beside it under `Flagged for review`, `Tasks and follow-up`, or `Team activity` (`Flags` or `Tasks`) and confirm `Delete` in `Delete this flag?` or `Delete this task?` (available only to the person who added the entry and to administrators).

## Data

### Patient flags (`app.patient_flags`)

| Column | Validation / values | Notes |
|---|---|---|
| `patient_id`, `flagged_by`, `resolved_by` | Foreign keys (`clinical.patients`, `app.users`) | `flagged_by` is set to the authenticated user on create; `resolved_by` and `resolved_at` are set when `update` receives `resolve = true`. |
| `domain` | Required on create; one of `condition`, `medication`, `procedure`, `measurement`, `observation`, `genomic`, `imaging`, `general` | Filterable via `?domain=<domain>`. |
| `record_ref` | Required on create; validated by `ValidRecordRef` (`^[a-z]+:\d+$` with domain in the 8 values above) | Points to the flagged record (for example, `genomic:42`). |
| `severity` | `critical`, `attention`, or `informational` | Editable after creation. |
| `title`, `description` | `title` max 255 characters; `description` optional, max 2,000 characters | Editable after creation. |

### Patient tasks (`app.patient_tasks`)

| Column | Validation / values | Notes |
|---|---|---|
| `patient_id`, `created_by`, `assigned_to`, `completed_by` | Foreign keys (`clinical.patients`, `app.users`) | `created_by` is set to the authenticated user; setting `status = 'completed'` automatically populates `completed_at` and `completed_by`. |
| `domain`, `record_ref` | Optional on create; same 8 domains and `ValidRecordRef` format | Allows patient-level tasks without a single record anchor. |
| `due_date` | Optional date; `after_or_equal:today` on create (unrestricted date on update) | Displayed on `Today` ordered by `due_date ASC NULLS LAST, id ASC`. |
| `priority` | `low`, `normal`, `high`, or `urgent` | Editable after creation. |
| `status` | `pending`, `in_progress`, `completed`, or `cancelled` | Listing `GET /api/patients/{patient}/tasks` defaults to `pending` and `in_progress` when `?status` is omitted. |

## Method

`ValidRecordRef` enforces syntactic validity (`domain:integer_id` across the 8 allowed domains) without verifying whether the target record identifier exists in its domain table.

Flag listing (`GET /api/patients/{patient}/flags`) returns all flags ordered by `created_at DESC`, optionally filtered by `domain` and `resolved` (`true` for `resolved_at IS NOT NULL`, `false` for `resolved_at IS NULL`). Task listing (`GET /api/patients/{patient}/tasks`) filters to `status IN ('pending', 'in_progress')` by default unless an explicit `status` parameter is supplied.

## Interpretation

Unresolved flags (`resolved_at IS NULL`) and non-closed tasks (`status NOT IN ('completed', 'cancelled')`) increment the workspace-wide counters on `Today` and per-patient badges on the patient roster.

## Limits

- `ValidRecordRef` checks syntax and domain name only; it does not check that the referenced record exists or belongs to the specified patient.
- Reopening a resolved flag or clearing `completed_at`/`completed_by` when moving a task away from `completed` is not handled automatically by the update controllers.
- Deleting a patient flag or task removes the row permanently from the record (use `Resolve` on flags or mark tasks complete to keep a record of handled work); decision follow-ups shown alongside patient tasks under `Tasks and follow-up` do not offer a delete control.

## Access and audit

All flag and task routes require `auth:sanctum`, `RequireAssignedAccount`, and `throttle:api` (300 requests per minute per authenticated user), and are audited by `audit.phi:patients` (`LogPhiAccess`):

| Method | Endpoint | Authorization beyond auth | Audit action |
|---|---|---|---|
| `GET` | `/api/patients/{patient}/flags` | Open clinical workspace | `phi.access` |
| `POST` | `/api/patients/{patient}/flags` | Open clinical workspace | `phi.write` |
| `PATCH` | `/api/flags/{flag}` | Open clinical workspace | `phi.write` |
| `DELETE` | `/api/flags/{flag}` | Creator, `admin`, or `super-admin` | `phi.write` |
| `GET` | `/api/patients/{patient}/tasks` | Open clinical workspace | `phi.access` |
| `POST` | `/api/patients/{patient}/tasks` | Open clinical workspace | `phi.write` |
| `PATCH` | `/api/tasks/{task}` | Open clinical workspace | `phi.write` |
| `DELETE` | `/api/tasks/{task}` | Creator, `admin`, or `super-admin` | `phi.write` |

Related capabilities: [Overview](/handbook/overview), [Patient roster](/handbook/patient-roster), [Follow-ups](/handbook/follow-ups).

## Implementation sources

- `backend/app/Http/Controllers/PatientFlagController.php` (`index`, `store`, `update`, `destroy`)
- `backend/app/Http/Controllers/PatientTaskController.php` (`index`, `store`, `update`, `destroy`)
- `backend/app/Http/Requests/StorePatientFlagRequest.php`
- `backend/app/Http/Requests/StorePatientTaskRequest.php`
- `backend/app/Rules/ValidRecordRef.php` (`validate`, `VALID_DOMAINS`)
- `backend/app/Models/PatientFlag.php` (`PatientFlag`)
- `backend/app/Models/PatientTask.php` (`PatientTask`)
- `backend/routes/api.php` (Patient flags and patient tasks route groups)
- `frontend/src/features/patient-profile/components/InlineActionMenu.tsx` (`InlineActionMenu`)
- `frontend/src/features/patient-profile/components/CollaborationPanel.tsx` (`CollaborationPanel`)
- `frontend/src/features/patient-profile/components/record/OpenItems.tsx` (`FlagList`, `WorkList`, `DecisionList`)
- `frontend/src/features/patient-profile/components/record/DeleteEntry.tsx` (`DeleteEntry`)
- `frontend/src/features/patient-profile/components/record/RecordSummary.tsx` (`RecordSummary`)
