---
id: cardiac-heart-team
title: Cardiac Heart Team
section: Case review
order: 260
route: /cases
status: limited
summary: Provides a data-only Cardiac Heart Team and TAVR case board with 20 clinician-entered clinical inputs, a 6-item candidacy rubric, and a 9-stage workflow.
---

## Purpose

The Cardiac Heart Team pack (`cardiac-heart-team-tavr`) structures multidisciplinary Heart Team review of aortic valve disease and transcatheter aortic valve replacement (TAVR) candidacy from referral through follow-up, reflecting the multidisciplinary Heart Team evaluation workflow recommended in the 2020 ACC/AHA valvular heart disease guideline [1]. By design, it records clinician-entered clinical, echocardiographic, frailty, and risk-score inputs and structured Heart Team decisions without calculating surgical risk scores, applying clinical cutoffs, or recommending a procedure.

## Using it

1. Open `Cases`, click `Board templates` (or `New case`), and select `Cardiac Heart Team / TAVR (research demo)` with specialty `surgical` and case type `surgical_review`.
2. Enter the referral question and any available clinician-reported values (`Edit inputs` / `Save inputs` on `Overview`), including hemodynamics, vascular access, Society of Thoracic Surgeons Predicted Risk of Mortality (STS-PROM) with source and date, frailty, comorbidities, and patient goals.
3. Review the 6-item candidacy rubric and 6-step meeting agenda during board preparation.
4. Advance the case through its 9-stage workflow on `Overview` (`Next stage` and `Change stage`) as workup, optimization, procedure planning, procedure, recovery, and follow-up occur.
5. On `Decisions`, click `Propose decision` and optionally complete `Heart Team review (optional)` with `candidacy` (`undecided`, `candidate`, `deferred`, or `not_candidate`) plus optimization, procedural, and follow-up plans.

## Data

### Structured inputs (20 fields in `CardiacHeartTeamPack::fields`)

| Category | Field keys and types / units |
|---|---|
| Referral and symptoms | `referral_question` (required string), `nyha_class` (`I`, `II`, `III`, or `IV`) |
| Valve and cardiac imaging | `aortic_valve_area_cm2` (number, `cm²`), `mean_gradient_mmhg` (number, `mmHg`), `lvef_percent` (number, `%`), `access_assessment` (string) |
| Clinician-reported surgical risk | `sts_prom_percent` (number, `%`), `sts_prom_source` (string) |
| Comorbidities (`yes` / `no` / `unknown`) | `ischemic_heart_disease`, `heart_failure_history`, `cerebrovascular_disease`, `insulin_therapy`, `home_oxygen` |
| Labs, pulmonary, and frailty | `creatinine_mg_dl` (number, `mg/dL`), `gait_speed_seconds` (number, `seconds` for 5-meter walk), `clinical_frailty_scale` (number, `1` to `9`), `fev1_percent_predicted` (number, `% predicted`), `hemoglobin_g_dl` (number, `g/dL`) |
| Plans and goals | `optimization_plan` (string), `patient_goals` (string) |

### Candidacy rubric and structured decision review

- **6-item candidacy rubric:** `echo_reviewed` (required), `ct_reviewed` (required), `surgical_review` (required), `anesthesia_review` (required), `frailty_recorded` (optional), and `patient_goals` (required).
- **Structured `board_review` on `app.decisions`:** accepted only for cases whose template slug equals `cardiac-heart-team-tavr`; requires `candidacy` (`undecided`, `candidate`, `deferred`, or `not_candidate`) and accepts `optimization_plan`, `procedural_plan`, and `follow_up_plan` (each max 2,000 characters).

## Method

### Nine-stage Heart Team state machine

```text
Initial state: referred

States (9):
  referred, workup, heart_team_review, optimization,
  procedure_planning, procedure, recovery, follow_up, closed

Allowed transitions (13):
  referred           -> workup             (begin_workup)
  workup             -> heart_team_review  (submit_for_review)
  heart_team_review  -> workup             (request_information)
  heart_team_review  -> optimization       (optimize)
  optimization       -> heart_team_review  (return_to_team)
  heart_team_review  -> procedure_planning (plan_procedure)
  heart_team_review  -> follow_up          (choose_care_without_procedure)
  procedure_planning -> heart_team_review  (return_to_team)
  procedure_planning -> procedure          (begin_procedure)
  procedure          -> recovery           (begin_recovery)
  recovery           -> follow_up          (discharge)
  follow_up          -> heart_team_review  (return_to_team)
  follow_up          -> closed             (close)
```

### Typed input extraction (`CardiacHeartTeamPack::typedInputs`)

Because `structured_data` stores strings, `typedInputs` parses non-blank entries into typed values without guessing or coercing invalid entries:

```text
For each declared field f:
  text = trim(case.structured_data[f.key] ?? "")
  if text = "": skip
  if f.type = "number":
      usable = is_numeric(text) and is_finite(float(text))
      if usable -> values[f.key] = float(text)
      else      -> append f.key to invalid
  else:
      usable = (f.options is absent) or (text in f.options, strict)
      if usable -> values[f.key] = text
      else      -> append f.key to invalid
```

### Worked example

Running `CardiacHeartTeamPack::typedInputs` on a case with `{"referral_question": "TAVR vs SAVR", "nyha_class": "III", "aortic_valve_area_cm2": "0.75", "lvef_percent": "not-a-number", "home_oxygen": "maybe"}`:

```text
values:
  referral_question     = "TAVR vs SAVR"
  nyha_class            = "III"
  aortic_valve_area_cm2 = 0.75

invalid:
  ["lvef_percent", "home_oxygen"]
```

## Interpretation

No automated surgical risk calculation (such as STS-PROM or EuroSCORE II) or valve-severity grading is performed. Clinicians must compute STS-PROM externally, record the source and date in `sts_prom_source`, and make all candidacy and procedural decisions independently.

## Limits

- **No risk calculator or clinical range validation.** Unlike the quantitative severe-stenosis thresholds and surgical-risk tiers in the 2020 ACC/AHA guideline [1], Aurora does not compute STS-PROM or assign valve severity grades; `typedInputs` checks numeric finiteness only and does not enforce physiological bounds (for example, `clinical_frailty_scale` within `1` to `9` or `lvef_percent` within `0` to `100`).
- **Pack installation.** `CardiacHeartTeamPack::install` upserts the template into `app.case_templates`; verify whether the pack has been installed in the active environment before creating a Heart Team case.
- **Data-only rubric.** The 6-item `candidacy_rubric` is exposed in template metadata as a checklist guide and does not block stage transitions or decision creation.

## Access and audit

Heart Team cases use standard case (`audit.phi:cases`, `CasePolicy`) and decision (`audit.phi:decisions`, `CasePolicy::view`) endpoints under `auth:sanctum`, `RequireAssignedAccount`, and `throttle:api` (300 requests per minute per authenticated user).

Related capabilities: [Cases](/handbook/cases), [Board templates and state machines](/handbook/board-templates-and-state-machines), [Decisions and voting](/handbook/decisions-and-voting).

## References

1. Otto CM, et al. 2020 ACC/AHA Guideline for the Management of Patients With Valvular Heart Disease: A Report of the American College of Cardiology/American Heart Association Joint Committee on Clinical Practice Guidelines. *Circulation*. 2021;143(5):e72-e227. doi:10.1161/CIR.0000000000000923 (PMID: 33332150).

## Implementation sources

- `backend/app/Services/Packs/CardiacHeartTeamPack.php` (`SLUG`, `install`, `advance`, `typedInputs`, `definition`, `fields`, `stateMachine`)
- `backend/app/Http/Controllers/DecisionController.php` (`store` validation of `board_review`)
- `backend/app/Services/CaseStateMachine.php` (`advance`, `nextStates`)
