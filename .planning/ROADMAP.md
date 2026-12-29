# Aurora roadmap

Reviewed 2026-12-29. Use the [GA task IDs](GA-READINESS-PLAN.md) for individual assignments and the [application checklist](comprehensive-app-completion-todo.md) for product capability.

| Milestone | Evidence required | Status |
|---|---|---|
| Stabilization and data contracts | Working adapters, migrations, ingestion, typed UI, case and meeting paths | Implemented and exercised with synthetic records |
| Isolated beta | Fresh install, assigned accounts, service probes, two-user delivery, browser journeys, repeatable restore and explicit disabled states | [Local verification record](../docs/testing/verification.md) |
| Coordinated beta | Approved revision and access boundary, operator handoff, tester accounts, rollback rehearsal and a monitored feedback channel | [Hosted for assigned testers](../docs/deployment/hosted-beta.md). Team enrollment, feedback and site recovery exercise remain with the operator. |
| Connected research release | All blocking IDs, hosted CI, independent security and data review, credential response, monitored services and real integration evidence | Open |
| Additional research features | Separate acceptance plans for licensed tools, model validation, optional data sharing and audio governance | Deferred or gated individually |

## Next sequence

1. Validate the candidate on clean, generated fixtures. Reconcile missing or failing workflows against the app checklist. Keep repeatable checks in CI.
2. Use the [tester worksheet](../docs/testing/beta.md) and [optional Heart Team board](../docs/interop/cardiac-demo.md). Record functional, keyboard, accessibility and usability findings separately.
3. On the approved site, issue individual accounts, record feedback, rehearse recovery and identify the monitoring owner. Keep shared patient systems and external services disconnected.
4. Complete W2 incident handling and review, W3 alert delivery and restore evidence, and W13 hosted checks before a connected GA release.
5. Activate a PACS, model, reference source or peer only after its own eligibility and validation checks. Enabling one integration never implies approval for another.

## Historical reference

The March stabilization criteria are in [REQUIREMENTS.md](REQUIREMENTS.md). Previous implementation phases remain in `phases/` and the [June plan](https://github.com/sudoshi/Aurora/blob/c0558e0/.planning/ROADMAP.md). Old branch names, test counts and topology descriptions are historical observations.
