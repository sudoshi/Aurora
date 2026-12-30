---
id: diagnostic-odyssey
title: Diagnostic odyssey
section: Rare disease
order: 500
route: /rare-disease
status: available
summary: Tracks an undiagnosed or rare-disease investigation through a nine-state workflow with audited transition history, phenotypes, and Phenopacket interchange.
---

## Purpose

Diagnostic odyssey structures multi-step rare-disease investigations from initial referral through deep phenotyping, genetic testing, prioritization, multidisciplinary team (MDT) review, Matchmaker Exchange (MME) searching, reanalysis, and resolution, addressing the coordinated rare-disease diagnostic workflow articulated by the International Rare Diseases Research Consortium (IRDiRC) [1]. Every state change is validated by a finite state machine and recorded in an immutable transition history with actor and optional note.

## Using it

1. Open `Rare disease` from the `Evidence` group in the left sidebar to inspect the diagnostic odyssey worklist.
2. Filter the worklist by stage (`Any stage`, `Referral`, `Phenotyping`, `Testing`, `Prioritization`, `MDT review`, `Matchmaking`, `Diagnosed`, `Reanalysis`, `Closed`), or click `New odyssey` (or open `Diagnostic odyssey` in a patient record's navigation list) to start a new investigation.
3. Open an odyssey to inspect its stage bar, `History`, `Reanalysis alerts`, `Phenotype`, and `Similar cases elsewhere`.
4. Add observed or excluded HPO features under `Phenotype`, or use `Import Phenopacket` and `Export Phenopacket` in the header.
5. Advance the odyssey by entering an optional `Note kept with the move (optional)` and selecting an allowed stage next to `Move to`.

## Data

### Tables

- `app.diagnostic_odysseys`: stores `patient_id`, optional `case_id`, `title`, `referral_reason`, `status` (9 states), `progress_status` (`in_progress`, `solved`, `unsolved`), `solved_at`, `created_by`, and soft-delete `deleted_at`.
- `app.odyssey_transitions`: append-only audit trail per odyssey recording `from_status` (`null` on creation), `to_status`, `actor_id`, `note`, and timestamp.
- `app.phenotype_features`: HPO terms linked to the odyssey (see [Phenotype capture (HPO)](/handbook/phenotype-capture-hpo)).

## Method

### Nine-state finite state machine (`OdysseyStateMachine`)

Creating an odyssey (`OdysseyService::create`) initializes `status = referral`, `progress_status = in_progress`, and inserts the initial transition (`null -> referral`, note `"Odyssey created"`) inside one transaction. Subsequent transitions (`POST /api/odysseys/{odyssey}/transition`) must match the transition table below or fail with Hypertext Transfer Protocol (HTTP) status 422:

```text
States (9):
  referral, phenotyping, testing, prioritization, mdt_review,
  matchmaking, diagnosed, reanalysis, closed

Allowed transitions:
  referral       -> phenotyping
  phenotyping    -> testing, mdt_review
  testing        -> prioritization
  prioritization -> mdt_review
  mdt_review     -> matchmaking, diagnosed, reanalysis, testing
  matchmaking    -> mdt_review, diagnosed, reanalysis
  reanalysis     -> mdt_review, diagnosed, closed
  diagnosed      -> closed, reanalysis
  closed         -> (none; terminal)

Derived progress_status on transition to state s (given current progress_status):
  solved       if s = diagnosed
  unsolved     if s = reanalysis
  solved       if s = closed and current = solved
  unsolved     if s = closed and current != solved
  in_progress  otherwise

solved_at:
  Set to now() when s = diagnosed; preserved unchanged on other transitions.
```

### Worked example

Tracing a typical undiagnosed case through `OdysseyStateMachine`:

```text
1. Create odyssey:         status = referral,       progress_status = in_progress
2. referral -> testing:    REJECTED (only phenotyping allowed from referral)
3. referral -> phenotyping -> testing -> prioritization -> mdt_review:
                           status = mdt_review,     progress_status = in_progress
4. mdt_review -> reanalysis:
                           status = reanalysis,     progress_status = unsolved
5. reanalysis -> diagnosed:
                           status = diagnosed,      progress_status = solved, solved_at = now()
6. diagnosed -> closed:    status = closed,         progress_status = solved (allowedFrom = [])
7. Alternative close without diagnosis (reanalysis -> closed):
                           status = closed,         progress_status = unsolved (allowedFrom = [])
```

## Interpretation

Closing an odyssey from `diagnosed` preserves `progress_status = solved`, while closing directly from `reanalysis` keeps `progress_status = unsolved`, so closing ends active work without inventing or undoing a diagnosis. The `Today` overview counts open odysseys as non-deleted rows whose `status` is neither `closed` nor `diagnosed`.

## Limits

- `OdysseyService::transition` does not check an expected `from_status` (optimistic concurrency lock), unlike `CaseStateMachine::advance`.
- Odyssey records follow Aurora's open clinical workspace model rather than case-team scoping, even when `case_id` is populated, and Aurora tracks workflow stages without automated diagnostic-yield benchmarking or automated multi-omic re-annotation pipelines described in IRDiRC frameworks [1].

## Access and audit

All diagnostic odyssey endpoints require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), and `audit.phi:odyssey` (`LogPhiAccess`):

| Method | Endpoint | Audit action |
|---|---|---|
| `GET` | `/api/odysseys`, `/api/patients/{patient}/odysseys`, `/api/odysseys/{odyssey}` | `phi.access` |
| `POST` | `/api/patients/{patient}/odysseys`, `/api/odysseys/{odyssey}/transition` | `phi.write` |
| `GET` / `POST` | `/api/odysseys/{odyssey}/phenopacket`, `/api/odysseys/{odyssey}/import-phenopacket` | `phi.access` / `phi.write` |

Related capabilities: [Phenotype capture (HPO)](/handbook/phenotype-capture-hpo), [Phenopacket exchange](/handbook/phenopacket-exchange), [Matchmaker Exchange](/handbook/matchmaker-exchange), [Phenotype-driven gene ranking](/handbook/phenotype-driven-gene-ranking).

## References

1. Boycott KM, et al. International cooperation to enable the diagnosis of all rare genetic diseases. *American Journal of Human Genetics*. 2017. doi:10.1016/j.ajhg.2017.04.003 (PMID: 28475856).

## Implementation sources

- `backend/app/Services/RareDisease/OdysseyStateMachine.php` (`STATES`, `TRANSITIONS`, `canTransition`, `allowedFrom`, `progressStatusFor`)
- `backend/app/Services/RareDisease/OdysseyService.php` (`create`, `transition`)
- `backend/app/Http/Controllers/DiagnosticOdysseyController.php` (`index`, `store`, `show`, `transition`, `worklist`)
- `backend/routes/api.php` (Diagnostic odyssey route group)
- `frontend/src/features/rare-disease/pages/RareDiseaseWorklistPage.tsx` (`RareDiseaseWorklistPage`)
- `frontend/src/features/rare-disease/pages/OdysseyDetailPage.tsx` (`OdysseyDetailPage`, `StageControl`, `History`)
- `frontend/src/features/rare-disease/components/CreateOdysseyDialog.tsx`
- `frontend/src/features/rare-disease/components/OdysseyStatusStepper.tsx`
