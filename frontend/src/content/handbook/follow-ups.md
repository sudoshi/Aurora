---
id: follow-ups
title: Follow-ups
section: Case review
order: 240
route: /decisions
status: available
summary: Tracks post-decision action items linked to a case decision and patient, with assignees, due dates, status transitions, and completion timestamps.
---

## Purpose

Follow-ups convert a clinical board decision into concrete, assignable action items (such as ordering a confirmatory biopsy, scheduling a referral, or checking repeat imaging) and surface open items on the `Today` workspace until completed or cancelled.

## Using it

1. Open a decision from `Decisions` (`All decisions`, `Awaiting your vote`, or `Follow-up`) or from a case's `Decisions` tab, and click `Votes and follow-up` on a decision card.
2. Add a follow-up by entering a title, optional description, optional assignee, and optional due date.
3. Track open follow-ups on the `Follow-up` tab in `Decisions` (toggle `Show completed and cancelled` to view closed items), on `Today` (`Tasks and follow-up`), or on the patient record's `Summary` view and `Team activity` (`Ctrl+Shift+C`) panel (where open follow-ups can be marked completed directly).
4. Update a follow-up's status across `pending`, `in_progress`, `completed`, or `cancelled` as clinical actions are carried out.
5. Reassign the follow-up or adjust its due date if responsibility or timing changes.

## Data

Follow-up rows are stored in `app.follow_ups`:

| Column | Constraints / values | Notes |
|---|---|---|
| `decision_id`, `patient_id` | Foreign keys (`app.decisions`, `clinical.patients`) | `patient_id` is inherited automatically from the parent decision on creation. |
| `title` | Required string, max 255 characters | Displayed on the decision view and `Today`. |
| `description` | Optional text | Free-text instructions or completion notes. |
| `assigned_to` | Optional integer referencing `app.users` | Assignee shown with user name. |
| `due_date` | Optional date | Used to sort open follow-ups on `Today` (`due_date ASC NULLS LAST, id ASC`). |
| `status` | `pending` (initial), `in_progress`, `completed`, or `cancelled` | Editable via `PATCH /api/follow-ups/{followUp}`. |
| `completed_at` | Nullable timestamp | Set automatically when status changes to `completed`; cleared to `null` when changed away from `completed`. |

## Method

Creating a follow-up (`POST /api/decisions/{decision}/follow-ups`) always initializes `status = pending` and copies `patient_id` from the parent decision. Updating a follow-up (`PATCH /api/follow-ups/{followUp}`) compares the incoming `status` to the stored status:

```text
if incoming status is provided and incoming status != current status:
    completed_at = now()   if incoming status = "completed"
                   null    otherwise
```

On `GET /api/workspace/overview`, `WorkspaceOverviewService::overview` counts and lists up to 8 follow-ups joined through `app.decisions` for cases accessible to the signed-in user where `status NOT IN ('completed', 'cancelled')`, ordered by `due_date ASC NULLS LAST, id ASC`.

## Interpretation

Unlike general [Flags and tasks](/handbook/flags-and-tasks) (which attach directly to a patient record and are visible across the open clinical workspace), follow-ups inherit the team-scoped visibility of their parent decision's case. Moving a completed follow-up back to `in_progress` or `pending` clears `completed_at` to `null`.

## Limits

- No `DELETE` endpoint exists for follow-ups; unwanted items are closed by setting `status = cancelled`.
- `POST /api/decisions/{decision}/follow-ups` does not enforce `due_date >= today` (past due dates are accepted).
- `assigned_to` validates that the user exists in `app.users` but does not require the assignee to be active or a member of the parent case team.

## Access and audit

Follow-up endpoints require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), `audit.phi:decisions` (`LogPhiAccess`), and `CasePolicy::view` on the parent decision's case:

| Method | Endpoint | Audit action |
|---|---|---|
| `GET` | `/api/decisions/{decision}/follow-ups` | `phi.access` |
| `POST` | `/api/decisions/{decision}/follow-ups` | `phi.write` |
| `PATCH` | `/api/follow-ups/{followUp}` | `phi.write` |

Related capabilities: [Decisions and voting](/handbook/decisions-and-voting), [Flags and tasks](/handbook/flags-and-tasks), [Overview](/handbook/overview).

## Implementation sources

- `backend/app/Http/Controllers/DecisionController.php` (`followUps`, `addFollowUp`, `updateFollowUp`, `authorizeCaseAccess`)
- `backend/app/Services/WorkspaceOverviewService.php` (`overview`)
- `backend/routes/api.php` (Decisions route group)
- `frontend/src/features/decisions/pages/DecisionDashboardPage.tsx` (`FollowUps`)
- `frontend/src/features/collaboration/components/FollowUpList.tsx` (`FollowUpItem`)
- `frontend/src/features/patient-profile/components/record/OpenItems.tsx` (`WorkList`)
