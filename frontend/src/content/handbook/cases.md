---
id: cases
title: Cases
section: Case review
order: 200
route: /cases
status: available
summary: Creates and manages team-scoped clinical review cases linked to patients, board templates, stage workflows, and multidisciplinary team rosters.
---

## Purpose

Cases are the team-scoped unit of clinical review in Aurora. While underlying patient records remain broadly readable across Aurora's open clinical workspace, each case restricts its curated clinical question, discussions, annotations, documents, and decisions to its creator, invited team members, and administrators.

## Using it

1. Open `Cases` from the `Case review` group in the left sidebar.
2. Filter the case list by `Status` (including `Archived` to list archived cases), `Specialty`, `Urgency`, or `Search cases`, click `Board templates` to inspect available templates, or select any open or closed case row to open it.
3. Click `New case`, enter a title, specialty, case type and urgency, then enter the clinical question and any board inputs. To link a patient, search by name or MRN and select a result. Check the name and identifier. Clear the search if you intend to create a case without a link.
4. Inside a case, switch between `Overview`, `Discussion`, `Decisions`, `Documents`, `Annotations`, and `Team`.
5. On `Team`, search active teammates by display name and assign a role (`presenter`, `reviewer`, `observer`, or `coordinator`).
6. On `Overview`, advance a stateful board case with `Next stage` and `Change stage`, edit inputs with `Edit inputs`, close the case (`Case status` -> `Closed`, which locks edits until the creator or an administrator clicks `Reopen case`), or click `Archive` to archive it.
7. To return an archived case to active review, select `Archived` under `Status` on `Cases` and click `Restore` beside the case (available to the case creator and administrators).

### Changing a patient link

Use `Edit case` and `Clear patient` to remove the current selection. Select a new patient or leave the search empty to remove the link. Choose `Review patient change` and compare the current and proposed records. Existing discussions, documents and decisions remain with the case. Check that they belong with the intended record. If you are unsure, choose `Cancel` to return to your draft. If the link changed during editing, close the form and check the case again. After saving, verify the identifiers in the case header.

## Data

### Case fields (`app.cases`)

| Field | Constraints / allowed values | Notes |
|---|---|---|
| `title` | Required string, max 255 characters | Searchable by case-insensitive substring (`ILIKE`). |
| `specialty` | Required: `oncology`, `surgical`, `rare_disease`, or `complex_medical` | Filterable on listing. |
| `case_type` | Required: `tumor_board`, `surgical_review`, `rare_disease`, or `medical_complex` | Classifies the review format. |
| `urgency` | Optional: `routine`, `urgent`, or `emergent` | Filterable on listing. |
| `status` | `draft`, `active`, `in_review`, `closed`, or `archived` | Editable on update; closing or archiving locks all other fields until reopened; deleting archives and soft-deletes the case, and restoring returns it as `active`. |
| `patient_id` | Optional integer referencing `clinical.patients` | May be null or explicitly cleared to null on update. |
| `clinical_question`, `summary` | Optional strings (max 5,000 and 10,000 characters) | Captures the board question and narrative summary. |
| `template_id`, `state`, `structured_data` | Optional `app.case_templates` reference, board stage string, and up to 50 key-value text entries (max 10,000 characters each) | Soft-validated by `BoardTemplateService`; see [Board templates and state machines](/handbook/board-templates-and-state-machines). |

### Team membership (`app.case_team_members`)

Each row links `(case_id, user_id)` with `role` in `presenter`, `reviewer`, `observer`, or `coordinator`, plus `invited_at` and `accepted_at`. Creating a case automatically adds the creator as `coordinator` with both timestamps set.

## Method

### Case creation, locking, archival, and restoration

`CaseService::createCase` inserts the `app.cases` row with `created_by = actor_id` and immediately inserts the creator into `app.case_team_members` with `role = coordinator`. When `template_id` is supplied, `CaseController::store` runs `BoardTemplateService::validate` (returning warnings in response metadata without blocking creation) and initializes `state` from `CaseStateMachine::initialState`.

When a case has `status` equal to `closed` or `archived`, `CaseController::update` rejects any request that includes any key other than `status` with Hypertext Transfer Protocol (HTTP) status 422 (`"This case is closed. Reopen it to make changes."`). Sending `status` alone (for example `{status: "active"}`) reopens a closed case.

Deleting a case (`DELETE /api/cases/{case}`) calls `CaseService::archiveCase` (setting `status = archived` and `closed_at = now()`) and then soft-deletes the row. Listing with `GET /api/cases?status=archived` includes soft-deleted rows via `withTrashed()` in `CaseService::getCasesForUser`, and `CaseController::index` attaches `can_restore` (`CasePolicy::delete`) to each returned row. Restoring an archived case (`POST /api/cases/{case}/restore`, `CaseController::restore`) looks up the case with `withTrashed()`, requires `CasePolicy::delete` (creator or `admin`/`super-admin`), rejects any case whose `status` is not `archived` with HTTP 422, and runs `CaseService::restoreCase` inside a transaction to un-delete the row and set `status = 'active'` and `closed_at = null`.

### Team candidate lookup and membership rules

- `GET /api/cases/{case}/team/candidates?q=<query>` requires 2 to 80 characters, escapes `%`, `_`, and `\`, filters to active users (`is_active = true`) excluding `created_by` and existing `case_team_members`, and returns at most 15 `{id, name}` pairs ordered by `name ASC, id ASC` (omitting email addresses).
- `POST /api/cases/{case}/team` requires an active user (`is_active = 1`); duplicate membership returns Hypertext Transfer Protocol (HTTP) status 409.
- `DELETE /api/cases/{case}/team/{user}` refuses to remove the case creator (`created_by`) with HTTP 422.

## Interpretation

On `GET /api/cases/{case}`, `can_update` is `true` only when the signed-in user passes `CasePolicy::update` and the case `status` is neither `closed` nor `archived`. `agenda_sessions` lists non-cancelled sessions carrying the case on their agenda, ordered by `scheduled_at DESC`.

## Limits

- Only case creators and administrators (`admin` or `super-admin`) can archive/delete or restore an archived case; invited team members can edit case fields and manage team rosters while the case is open.
- A `closed` or `archived` case rejects every field change in `PUT /api/cases/{case}` except `status` alone (HTTP 422), and updating `structured_data` is rejected with HTTP 422 whenever the case has no board template.
- Archived cases cannot be opened directly while archived; they must be restored to `active` first via `POST /api/cases/{case}/restore`.
- Changing `template_id` after creation is not supported by `CaseController::update`.

## Access and audit

All case endpoints require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), and `audit.phi:cases` (`LogPhiAccess`). Access is enforced by `CasePolicy` (creator, team member, or `admin`/`super-admin`):

| Method | Endpoint | Policy check | Audit action |
|---|---|---|---|
| `GET` | `/api/cases` | Scoped to `forUser` (creator, member, or admin) | `phi.access` |
| `POST` | `/api/cases` | Any authenticated active user | `phi.write` |
| `GET` | `/api/cases/{case}` | `view` | `phi.access` |
| `PUT` / `PATCH` | `/api/cases/{case}` | `update` | `phi.write` |
| `POST` | `/api/cases/{case}/transition` | `update` | `phi.write` |
| `DELETE` | `/api/cases/{case}` | `delete` (creator or admin/super-admin) | `phi.write` |
| `POST` | `/api/cases/{case}/restore` | `delete` (creator or admin/super-admin) | `phi.write` |
| `GET` | `/api/cases/{case}/team/candidates` | `manageTeam` | `phi.access` |
| `POST` | `/api/cases/{case}/team` | `manageTeam` | `phi.write` |
| `DELETE` | `/api/cases/{case}/team/{user}` | `manageTeam` | `phi.write` |

Related capabilities: [Board templates and state machines](/handbook/board-templates-and-state-machines), [Sessions](/handbook/sessions), [Decisions and voting](/handbook/decisions-and-voting), [Case documents and annotations](/handbook/case-documents-and-annotations).

## Implementation sources

- `backend/app/Http/Controllers/CaseController.php` (`index`, `store`, `show`, `update`, `transition`, `destroy`, `restore`, `teamCandidates`, `addTeamMember`, `removeTeamMember`)
- `backend/app/Services/CaseService.php` (`createCase`, `updateCase`, `archiveCase`, `restoreCase`, `addTeamMember`, `removeTeamMember`, `getCasesForUser`)
- `backend/app/Policies/CasePolicy.php` (`view`, `update`, `delete`, `manageTeam`)
- `backend/routes/api.php` (Cases route group)
- `backend/app/Http/Middleware/LogPhiAccess.php` (`LogPhiAccess`)
- `frontend/src/features/cases/pages/CaseListPage.tsx` (`CaseListPage`, `CaseTable`)
- `frontend/src/features/cases/components/ArchivedCases.tsx` (`ArchivedCases`)
- `frontend/src/features/cases/pages/CaseDetailPage.tsx` (`CaseDetailPage`, `LABELS`)
- `frontend/src/features/cases/pages/caseDetail/CaseHeader.tsx` (`CaseHeader`, `ConfirmClose`)
- `frontend/src/features/cases/components/CaseForm.tsx` (`CaseForm`)
- `frontend/src/features/cases/components/CaseTeamPanel.tsx` (`CaseTeamPanel`)
- `frontend/src/features/cases/components/TemplateBrowser.tsx` (`TemplateBrowser`)
