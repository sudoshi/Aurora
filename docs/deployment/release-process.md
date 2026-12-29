# Aurora release procedure

Use the [site record](hosted-beta.md) for the approved synthetic project. Use the [connected checklist](ga-operator-checklist.md) for any other target. A public Git tag or the June deployment script does not select the beta.

## Establish the candidate

1. Record the owner, intended site, audience, authorized action and source revision. Identify the previous known-good release and restoration owner. Confirm the target will use generated data only.
2. Review tracked and untracked changes, including frontend modules and lockfiles. Separate unrelated host edits from the candidate. Use [the validation procedure](../../CONTRIBUTING.md), current-source scanning and the [milestone check](../../scripts/check-milestones.py). A clean source scan does not close the historical credential incident.
3. Freeze the reviewed inputs from the checkout. The destination must be outside the checkout. The packager uses Git's file list including eligible untracked files, rejects symlinks, deployment environments and selected secret or data file types, and includes the executable bit in the source digest. Review the resulting file list separately.
4. Save a private record of the source digest, base revision, resolved image IDs, test results and upgrade notes. A source digest identifies the input tree. Base images fetched by tag may change, so retain the previous working images for rollback.

```bash
release=$(python3 scripts/package-beta.py --output-dir "$HOME/.local/share/aurora-beta-hosted/releases")
python3 scripts/package-beta.py --verify "$release"
```

Use a separate copy of this snapshot for local package installs, test dependencies and caches. Do not write build output, dependencies or state into the frozen source. Reverify before promotion.

## Rehearse with synthetic records

- Use a dedicated [rehearsal project](beta.md) on a high loopback port other than 8085. Test a fresh install and a second startup against populated test volumes. Verify existing users, cases and messages persist.
- Run `contracts`, `metrics`, `cardiac-demo` and `AURORA_BETA_CARDIAC=1 scripts/beta.sh test`. Run `baseline` separately. Keep credentials and artifacts private.
- Take a checkpoint and run `restore-test`. Confirm the [restore expectations](restore-drill.md). Rehearse recovery against a separate restored target when schema compatibility is uncertain.
- Review [test results](../testing/verification.md), unavailable states and migration effects. Keep a separate record of manual checks still required.

## Promote an approved synthetic release

Use the frozen release directory with the approved operating account. On a new host only, `scripts/hosted-beta.sh init` generates independent runtime settings. On an established site retain its private state. Never initialize it with host application settings.

1. Confirm a valid certificate, the expected DNS and Apache vhost, HTTP redirect, forwarding of WebSocket upgrades and the single loopback publication. Check no unrelated listener owns 8085. Review the approved action with whoever is coordinating participants.
2. On an existing project, record the running images and source, back up the database and files, verify recovery and review schema changes before changing services. The initializer applies migrations on startup. An older image can be unsafe even if the schema change was additive.
3. From the frozen directory run `scripts/hosted-beta.sh validate` and `scripts/hosted-beta.sh build`. Before first publication, `stage` starts private dependencies, runs migrations and starts workers. `preview` checks the web image via a temporary random loopback port. Staging changes running application services on an existing project. Use the approved change window.
4. `scripts/hosted-beta.sh up` publishes through 8085. Run `check`, `status` and `metrics`. Verify the HTTPS redirect, TLS origin, login UI, synthetic notice, browser bundle and WSS. Only run the initial two-account launch check while the designated accounts have no active sessions. Routine checks should leave participant accounts alone.
5. Confirm the selected source and images, update the operator's `current` pointer, repeat the isolated backup check and record the result. On failure, hold invitations and use the [rollback procedure](rollback.md).

## Migration and downgrade notes

The beta starts with a new, private PostgreSQL database. The December migrations add account settings, assembly provenance, evidence sync fields, indexes, consent and disclosure records, board decisions and provenance for computed results. New discovery channels exclude a patient until an applicable grant exists. Older upload defaults cannot establish an assembly. Old scores may need reviewed recomputation. The [ClinVar guide](../interop/clinvar.md) explains release membership and retained data.

For an older research site, first inventory its actual schema, migrations, data sizes, role assignments, file locations, reference releases and disabled integrations. Plan for index duration and storage. Validate with a separately authorized copy. Do not copy the synthetic environment to that site, seed a populated clinical project or improvise a rollback of immutable records.

## Repository release

Before a shared release, obtain a green hosted run for the exact proposed revision. Compare the deployed and tested revisions. Review the [changelog](../../CHANGELOG.md), [operator record](ga-operator-checklist.md) and outstanding [GA tasks](../../.planning/GA-READINESS-PLAN.md). A Git push, tag, repository publication, shared credential change and history rewrite are separate decisions. The manual main-branch deployment job is for a separately reviewed connected target. It must never displace the active beta.
