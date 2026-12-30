---
id: board-templates-and-state-machines
title: Board templates and state machines
section: Case review
order: 210
route: /cases
status: available
summary: Defines specialty case templates, soft structured-data validation warnings, and optimistic-concurrency finite state machines for case stages.
---

## Purpose

Board templates configure how a multidisciplinary review board structures a case: which tabs to prioritize, which structured intake fields to collect, what agenda steps to follow, and whether the case moves through an explicit stage workflow. Validation is intentionally soft so incomplete data produce warnings without blocking clinical work, while stage transitions enforce declared workflow edges with optimistic concurrency checks.

## Using it

1. Open `Cases` from the `Case review` group and click `Board templates` to browse available specialty templates, or select a template directly inside `New case`.
2. Fill in the template's structured fields (`Edit inputs` / `Save inputs` on `Overview`); Aurora saves your entries and shows soft warnings if any required field is missing or has an unexpected type or option.
3. Open a stateful case on `Overview` to view its current `Stage: <stage>` badge and choose from the `Next stage` dropdown.
4. Click `Change stage` to advance the case along its board workflow.
5. If another clinician moved the stage first, Aurora refreshes the case so you see the updated stage before transitioning again.

## Data

Templates live in `app.case_templates` and are read through `GET /api/case-templates` (filterable by `specialty`, `case_type`, and `active=1`) and `GET /api/case-templates/{slug}`. Four specialty templates are seeded by `SpecialtyTemplateSeeder`, and a fifth pack (`cardiac-heart-team-tavr`) is defined by `CardiacHeartTeamPack`:

| Template slug | Specialty / case type | Stateful? | Initial state and transitions |
|---|---|---|---|
| `oncology-tumor-board` | `oncology` / `tumor_board` | No (`state_machine = null`) | Stateless; 4 structured fields (`primary_site` required, `histology`, `stage`, `key_biomarkers`). |
| `rare-disease-diagnostic-odyssey` | `rare_disease` / `rare_disease` | Yes (8 states) | Initial `referral`; 9 transitions across `referral`, `deep_phenotyping`, `testing`, `mdt_review`, `matchmaking`, `diagnosed`, `undiagnosed`, `reanalysis`. |
| `complex-surgical-planning` | `surgical` / `surgical_review` | Yes (7 states) | Initial `referred`; 6 linear transitions (`referred -> workup -> optimization -> decision -> procedure -> recovery -> closed`); includes 3-item candidacy rubric. |
| `complex-medical-case-review` | `complex_medical` / `medical_complex` | No (`state_machine = null`) | Stateless; 2 optional fields (`problem_list`, `goals_of_care`). |
| `cardiac-heart-team-tavr` | `surgical` / `surgical_review` | Yes (9 states) | Initial `referred`; 13 transitions; 20 structured fields and 6-item candidacy rubric; see [Cardiac Heart Team](/handbook/cardiac-heart-team). |

## Method

### Soft structured-data validation (`BoardTemplateService::validate`)

For each field definition `{key, type, required, options}` in `template.data_schema`:

```text
Symbols:
  data    = submitted structured_data map
  present = key exists in data and data[key] is not null and data[key] != ""

Checks per field (accumulates warning strings; never throws or rejects):
  1. If field.required is truthy and not present:
       append "Missing required field '<key>'." and continue
  2. Else if present and typeMatches(field.type ?? "string", data[key]) is false:
       append "Field '<key>' expected type <type>."
       (number checks is_numeric and is_finite; string/boolean/array check native type)
  3. Else if present and field.options is defined and data[key] not in field.options (strict):
       append "Field '<key>' is not one of the listed options."
```

### Finite state machine and optimistic concurrency (`CaseStateMachine`)

- `initialState(template)` returns `state_machine['initial'] ?? null`.
- `nextStates(case)` returns `[]` when `case.state` is empty or `case.status` is `closed` or `archived`; otherwise it returns the deduplicated list of non-empty `to` strings across all transitions where `from === case.state`.
- `canTransition(template, from, to)` returns `true` for stateless templates (`state_machine` empty), `false` for stateful templates with no transitions, and checks exact `(from, to)` membership otherwise.
- `POST /api/cases/{case}/transition` requires `{from, to}`:
  1. If saved `case.state != from`, returns Hypertext Transfer Protocol (HTTP) status 409 (`"The board stage has changed. Reload the case."`).
  2. If `to` is not in `nextStates(case)`, returns HTTP 422.
  3. `CaseStateMachine::advance` executes a conditional `UPDATE` matching `(id, template_id, status, state)` so concurrent updates race-safely fail with HTTP 409 rather than overwriting each other.

### Worked example

Running `BoardTemplateService::validate` and `CaseStateMachine::canTransition` against the `cardiac-heart-team-tavr` template with input `{"nyha_class": "V", "aortic_valve_area_cm2": "0.75", "lvef_percent": "not-a-number"}`:

```text
BoardTemplateService::validate warnings:
  1. "Missing required field 'referral_question'."
  2. "Field 'nyha_class' is not one of the listed options."
  3. "Field 'lvef_percent' expected type number."
  (aortic_valve_area_cm2 = "0.75" passes is_numeric + is_finite -> no warning)

CaseStateMachine::canTransition:
  from = "referred", to = "workup"    -> true
  from = "referred", to = "procedure" -> false
```

## Interpretation

Warnings returned in `meta.warnings` when creating or updating a case indicate incomplete or non-conforming board fields, not a failed save. Stateless templates leave `case.state = null` and expose no stage transition controls.

## Limits

- `CaseController::store` validates `structured_data.*` as `string`, so template fields declared with `type = boolean` or `type = array` in `data_schema` cannot satisfy `is_bool` or `is_array` through the HTTP API.
- Transitioning a case to a terminal board stage (such as `closed`) updates `case.state` only; it does not automatically set `case.status = 'closed'`.

## Access and audit

`GET /api/case-templates` and `GET /api/case-templates/{slug}` require `auth:sanctum`, `RequireAssignedAccount`, and `throttle:api` (300 requests per minute per authenticated user), with no PHI audit middleware because templates hold configuration rather than patient data. `POST /api/cases/{case}/transition` requires `CasePolicy::update` and is audited by `audit.phi:cases` (`phi.write`).

Related capabilities: [Cases](/handbook/cases), [Cardiac Heart Team](/handbook/cardiac-heart-team), [Diagnostic odyssey](/handbook/diagnostic-odyssey).

## Implementation sources

- `backend/app/Services/BoardTemplateService.php` (`resolve`, `validate`, `typeMatches`)
- `backend/app/Services/CaseStateMachine.php` (`nextStates`, `advance`, `initialState`, `canTransition`)
- `backend/app/Http/Controllers/CaseTemplateController.php` (`index`, `show`)
- `backend/app/Http/Controllers/CaseController.php` (`store`, `update`, `transition`)
- `backend/database/seeders/SpecialtyTemplateSeeder.php`
- `backend/routes/api.php` (Case templates and cases route groups)
- `frontend/src/features/cases/components/TemplateBrowser.tsx` (`TemplateBrowser`)
- `frontend/src/features/cases/pages/caseDetail/CaseTemplatePanel.tsx` (`CaseTemplatePanel`, `StageControl`)
- `frontend/src/features/cases/components/BoardFields.tsx` (`BoardFields`), `frontend/src/features/cases/components/boardValues.ts` (`boardFields`, `toBoardValues`, `trimBoardValues`)
