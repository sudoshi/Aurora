---
id: decisions-and-voting
title: Decisions and voting
section: Case review
order: 230
route: /decisions
status: available
summary: Proposes structured clinical recommendations on cases, tallies per-clinician agree/disagree/abstain votes, and finalizes board outcomes.
---

## Purpose

Decisions and voting record formal recommendations produced during case review, capture individual clinician votes with optional comments, and finalize each recommendation as approved, rejected, or deferred. Decisions remain linked to their parent case, optional board session, and patient record, and can carry structured Heart Team review fields or audited artificial intelligence (AI) draft provenance outside synthetic beta mode.

## Using it

1. Open `Decisions` from the `Case review` group and switch between `All decisions`, `Awaiting your vote`, and `Follow-up` (or open the `Decisions` tab inside a case).
2. Filter `All decisions` by `Status`, `Type`, or `Urgency`, or select any decision row to open its full detail dialog.
3. From an accessible case's `Decisions` tab (or a session's decision log), non-observer team members and administrators click `Propose decision`, choose a decision type, enter the recommendation, optional rationale, guideline reference, urgency, and optional agenda session, and submit.
4. Check the case, patient identifiers and recommendation. Under `Your vote`, select `Agree`, `Disagree` or `Abstain` to record or update your vote. Add an optional comment before voting. Use `Votes and follow-up` on a collapsed card to inspect the details.
5. Use `Board outcome` only when recording the board's decision. `Defer` takes effect immediately and leaves the decision open. `Approve` and `Reject` open a review dialog. Recheck the patient, case, recommendation and proposed outcome. Choose `Cancel` if anything differs. If Aurora reports a change, close the dialog and review the updated decision. `Confirm approval` and `Confirm rejection` are final. Observers can read the decision and vote counts.

## Data

### Decision fields (`app.decisions`)

| Column | Allowed values / limits | Notes |
|---|---|---|
| `case_id`, `patient_id`, `session_id`, `proposed_by`, `finalized_by` | Foreign keys | `patient_id` copied from the case; `session_id` must belong to a non-cancelled session containing the case on its agenda. |
| `decision_type` | `treatment_recommendation`, `diagnostic_workup`, `referral`, `monitoring_plan`, `palliative`, or `other` | Required on create. |
| `recommendation`, `rationale`, `guideline_reference` | `recommendation` required text; `rationale` optional text; `guideline_reference` optional max 255 characters | Editable via `PATCH /api/decisions/{decision}`. |
| `urgency` | `routine`, `urgent`, or `emergent` | Filterable on dashboard and case lists. |
| `status` | `proposed`, `under_review`, `approved`, `rejected`, or `deferred` | Starts as `proposed`; `finalize` sets `approved`, `rejected`, or `deferred` plus `finalized_at` and `finalized_by`. |
| `board_review` | Optional object (`candidacy` in `undecided`, `candidate`, `deferred`, `not_candidate`; optional `optimization_plan`, `procedural_plan`, `follow_up_plan` max 2,000 chars each) | Allowed only when the case uses the `cardiac-heart-team-tavr` template. |
| `ai_generated`, `ai_model`, `ai_confidence`, `ai_sources`, `ai_drafted_at`, `ai_review_metrics` | Provenance fields for AI-assisted drafts | Blocked with Hypertext Transfer Protocol (HTTP) status 403 when `beta.synthetic = true`; see [Decision drafting](/handbook/decision-drafting). |

### Votes (`app.decision_votes`)

One vote per `(decision_id, user_id)` pair (`DecisionVote::updateOrCreate`), storing `vote` (`agree`, `disagree`, or `abstain`) and optional `comment`.

## Method

### Vote aggregation and list visibility

`DecisionController::dashboard` (and workspace overview counts in `WorkspaceOverviewService::overview` and `DashboardController::stats`) applies both `Decision::visibleTo($user)` and `Decision::inOpenableCase()`, excluding decisions whose parent case has been archived (soft-deleted) so every row in the `Decisions` lists opens an accessible case. In `WorkspaceOverviewService::overview`, the `needs_my_vote` counter and `votes_needed` list (which populate `Awaiting your vote` on `Decisions` and `Today`) also exclude cases where a non-admin user holds `role = 'observer'` in `app.case_team_members`. `DecisionController::decisionPage` summarizes votes for each decision in list responses (`GET /api/decisions/dashboard` and `GET /api/cases/{case}/decisions`) using exact counts per category:

```text
votes_count   = total rows in app.decision_votes for decision_id
votes_summary = {
  agree:    count of rows where vote = "agree",
  disagree: count of rows where vote = "disagree",
  abstain:  count of rows where vote = "abstain"
}
```

### Voting and finalization behavior

- Submitting a second vote by the same user on the same decision overwrites that user's prior `vote` and `comment` via `updateOrCreate`.
- Finalization does not compute an automatic majority rule or enforce a minimum quorum: the finalizing clinician explicitly chooses `approved`, `rejected`, or `deferred`.
- Once a decision reaches `approved` or `rejected`, `DecisionController::whileOpen` (which acquires a row lock via `Decision::lockForUpdate()->findOrFail` inside a database transaction so concurrent edits, votes, and finalizations cannot race past the check) rejects any subsequent `update`, `vote`, or `finalize` request with HTTP 409 (`"This decision is final. Propose a new decision to change it."`). A `deferred` decision remains open to edits, votes, and later finalization.
- `DecisionController::isObserver` returns `true` when the caller does not hold `admin` or `super-admin` and has a `case_team_members` row with `role = 'observer'` on the parent case. Observers are refused `store` (propose), `update` (edit), `vote`, and `finalize` with HTTP 403 (`"Observers cannot propose a decision"`, `"Observers cannot edit a decision"`, `"Observers cannot vote on a decision"`, and `"Observers cannot finalize a decision"`). Follow-up task endpoints (`addFollowUp`, `updateFollowUp`) remain governed by `CasePolicy::view` without an observer check.

## Interpretation

`votes_summary` reflects clinician sentiment on the case team, not an automated decision outcome. A decision's authoritative status is determined by the clinician who calls `finalize`. Approved and rejected decisions are immutable; reversing or amending a final board outcome requires proposing a new decision.

## Limits

- While `observer` team members are blocked from proposing, editing, voting on, and finalizing decisions (HTTP 403) and excluded from `Awaiting your vote`, follow-up task creation and updates remain permitted for any user passing `CasePolicy::view`. Among non-observer team members and administrators, any user with `CasePolicy::view` access on the case can finalize a decision without chair-only enforcement or minimum vote quorum.
- Submitting AI draft provenance fields (`ai_generated`, `draft_id`, `ai_model`, `ai_confidence`, `ai_rationale`, `ai_sources`, or `ai_review`) is rejected with HTTP 403 in synthetic beta mode.

## Access and audit

All decision routes require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), `audit.phi:decisions` (`LogPhiAccess`), and case visibility (`CasePolicy::view` or `Decision::visibleTo`):

| Method | Endpoint | Audit action |
|---|---|---|
| `GET` | `/api/decisions/dashboard` | `phi.access` |
| `GET` | `/api/cases/{case}/decisions` | `phi.access` |
| `GET` | `/api/decisions/{decision}`, `/votes`, `/follow-ups` | `phi.access` |
| `POST` | `/api/cases/{case}/decisions` | `phi.write` |
| `PATCH` | `/api/decisions/{decision}` | `phi.write` |
| `POST` | `/api/decisions/{decision}/vote` | `phi.write` |
| `POST` | `/api/decisions/{decision}/finalize` | `phi.write` |

Related capabilities: [Cases](/handbook/cases), [Follow-ups](/handbook/follow-ups), [Decision drafting](/handbook/decision-drafting), [Cardiac Heart Team](/handbook/cardiac-heart-team).

## Implementation sources

- `backend/app/Http/Controllers/DecisionController.php` (`dashboard`, `index`, `decisionPage`, `show`, `votes`, `followUps`, `store`, `update`, `vote`, `finalize`, `whileOpen`, `isObserver`, `authorizeCaseAccess`)
- `backend/app/Models/Decision.php` (`scopeVisibleTo`, `scopeInOpenableCase`)
- `backend/app/Services/DecisionReviewService.php` (`stage`, `record`)
- `backend/app/Services/WorkspaceOverviewService.php` (`overview`)
- `backend/routes/api.php` (Decisions route group)
- `frontend/src/features/decisions/pages/DecisionDashboardPage.tsx` (`DecisionDashboardPage`, `DecisionDialog`, `FollowUps`)
- `frontend/src/features/cases/hooks/useIsObserver.ts` (`useIsObserver`)
- `frontend/src/features/collaboration/components/DecisionCapture.tsx` (`DecisionCapture`)
- `frontend/src/features/collaboration/components/DecisionCard.tsx` (`DecisionCard`)
- `frontend/src/features/collaboration/components/ProposeDecisionForm.tsx` (`ProposeDecisionForm`)
