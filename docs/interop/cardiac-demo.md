# Cardiac Heart Team / TAVR pack: demo and limits

GA plan item W10. An optional board for reviewing aortic valve disease as a team, from referral to follow-up. **It is a research demo for synthetic data only, not for patient care.**

## What it does not do

- It calculates no risk score. STS-PROM and frailty values are typed in by a clinician, and no RCRI total is produced.
- It applies no cut-offs, does not say whether a patient is a candidate, and recommends no treatment.
- It contains no guideline content. The guideline list is empty on purpose.
- The seeded case has no decision. Demo users enter it themselves.

The isolated beta disables external AI decision drafting.

## Install

The [hosted beta](../deployment/hosted-beta.md) includes the pack. To install it in a fresh local synthetic workspace, run from the repository root.

```bash
scripts/beta.sh cardiac-demo
```

It needs `AURORA_SYNTHETIC_BETA=true`, a database whose name ends in `_beta`, `_e2e` or `_test`, and the demo administrator account. Otherwise it stops and changes nothing. If the demo reviewer account exists, it is added to the case team.

Running it again updates the board but leaves the patient, case, tasks and session as they are.

To hide the board from the new-case form, set `is_active` to false on `cardiac-heart-team-tavr` in `app.case_templates`. Existing cases keep working, and running the seeder again does not switch it back on.

## What is installed

| Item | Content |
|---|---|
| Board | 20 input fields, 6 checklist items, 6 agenda items, 9 stages |
| Patient | "Synthetic Valve-Demo", `SYN-TAVR-001`, invented values |
| Case | Waiting for Heart Team review, with 14 fields filled in |
| Imaging | One echocardiogram and one planning CT, as records without images |
| Tasks | One for each checklist item; two link to the imaging studies |
| Session | "Cardiac Heart Team (synthetic)", two days ahead, with the case on its agenda |

**Stages:** referred → workup → Heart Team review → procedure planning → procedure → recovery → follow-up → closed. The team can also send a case for optimization or more workup, or go straight to follow-up without a procedure.

**Decision types:** Aurora accepts a fixed list, so the pack uses these:

| Heart Team topic | Decision type |
|---|---|
| Choice of treatment, procedure plan | Treatment recommendation |
| More tests needed | Diagnostic workup |
| Optimization before a procedure, later monitoring | Monitoring plan |
| Another specialty's opinion | Referral |

## Walkthrough

1. Sign in with the assigned demo reviewer. Search Cases for **Heart Team review** and open the synthetic aortic stenosis case. Inspect the current stage, annotations and board fields. The two imaging records are metadata only.
2. Choose **Edit Inputs**. Change one synthetic value, save and reload. Other fields should retain their values. A warning means the value needs review. No score or recommendation is computed.
3. Open **Decisions** and choose **Propose Decision**. Link the scheduled Cardiac Heart Team session, type the fictional recommendation and optionally record candidacy, optimization, procedural and follow-up notes. Each plan field accepts up to 2,000 characters.
4. Submit and reload. Reopen the meeting in a second browser profile, vote on the proposal, add a follow-up and record the team's final state. Confirm the same outcome appears on the decisions dashboard.
5. Use the next-stage selector to move the case. A second reviewer submitting an older stage must reload. Use a new case for a repeatable walk through all stages. Reseeding does not reopen a closed case.
6. For a new case, choose **New Case**, select the cardiac board, enter a referral question, then save. The case starts at referral. On a small display scroll inside the form to reach the remaining fields.

## Verification and limits

Run `AURORA_BETA_CARDIAC=1 scripts/beta.sh test` after installing the pack. Chromium creates a new case at 1280 × 800, edits and reopens the record, advances a stage and links a review to the seeded agenda. The backend tests cover vote, finalization, follow-up, closure, concurrent stage changes and team visibility.

The stage and case status are separate. Only cases on a meeting's agenda can link a decision to that meeting. Cancelling a meeting removes it from new choices. A review is optional. Candidacy records what the reviewer entered and never initiates an intervention. This demonstration supplies no validated rubric, score, treatment protocol, complete imaging dataset or clinical advice.
