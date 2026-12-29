# Contributing to Aurora

Work in a separate checkout with generated fixtures. Keep real records, exports, account settings, access tokens, browser traces and clinical images out of the repository and build contexts. Read the [project overview](.planning/PROJECT.md), [open decisions](.planning/codebase/CONCERNS.md) and [data-handling guide](docs/security/data-handling.md) first.

## Choose a task

1. Identify the [application capability](.planning/comprehensive-app-completion-todo.md) and [GA identifier](.planning/GA-READINESS-PLAN.md). Check branch state and local instructions. When using Concord, claim the intended files and resolve overlaps before editing.
2. Include a failing regression test or a reproducible example. Preserve externally visible response shapes and role checks. The [account workflow](.claude/rules/auth-system.md) is a project constraint. OMOP is read-only.
3. Exercise the user-facing success, empty, denied and unavailable states that apply. Avoid exposing provider, query or storage details in responses or test logs.
4. Update the relevant guide and test evidence. After an intentional status change, regenerate the planning summary with `python3 scripts/check-milestones.py --write`. Review the changes before submission.

## Supported checks

Use Docker Engine and Compose v2, Bash, Python 3.12 for the AI image, Python 3.13 for Python CI jobs, PHP 8.4 with Composer 2 for PHP development, Node 22.24 or later in the 22 series and npm 10. Start at the repository root.

```bash
scripts/check-beta-contracts.sh
python3 scripts/check-milestones.py
python3 scripts/build-tester-kit.py --check
scripts/test-backend.sh
scripts/check-monitoring.sh
```

The PHP script builds a test image with PCOV. It provisions only a new temporary PostgreSQL 17 instance with pgvector. It removes that generated project on exit. Never run the database tests on an application database. Example of a focused run in another disposable project follows.

```bash
scripts/test-backend.sh php vendor/bin/pest tests/Feature/Api/CaseTeamCandidatesTest.php
```

For standalone development in a clean backend copy without a host environment file, use the following separate checks. The OpenAPI generator reads source and requires development dependencies. It does not send requests. Regenerate the YAML after route, schema, middleware or validation changes using [the API procedure](docs/api/openapi.md).

```bash
(cd backend && composer install --no-interaction && composer audit)
(cd backend && vendor/bin/pint --test && vendor/bin/phpstan analyse --memory-limit=1G --no-progress)
(cd backend && php tests/openapi/generate.php --check && vendor/bin/pest tests/openapi)
```

The [FHIR step](.github/workflows/ci.yml) pins the CLI and its checksum. Run `backend/tests/fhir/validate.sh` only with the same isolated database configuration and Java 17 or later. Read the [terminology limits](docs/interop/clinical-adapters.md).

```bash
npm ci --prefix frontend
npm --prefix frontend run typecheck
(cd frontend && npx eslint src/ --max-warnings 0)
npm --prefix frontend test -- --run --coverage --maxWorkers=4
npm --prefix frontend run build
VITE_SYNTHETIC_BETA=true npm --prefix frontend run build
npm --prefix frontend audit --audit-level=high
npm ci --prefix e2e
node e2e/check-api.cjs
(cd e2e && npx tsc --noEmit && npx playwright install chromium)
node e2e/check-worksheet.cjs
```

Run the [AI checks](ai/README.md) and the [federation integration scenarios](docs/federation/compose-smoke.md) separately. See the [isolated stack guide](docs/deployment/beta.md) for the browser suite with real queues, Reverb and PostgreSQL. Use `scripts/beta.sh cardiac-demo` before `AURORA_BETA_CARDIAC=1 scripts/beta.sh test` for the complete rehearsal. The [viewer](docs/testing/ohif-viewer.md) and [Phen2Gene](docs/interop/phen2gene.md) use separate generated examples.

## Review and release

Include the tested revision, linked milestones, scope, migration and rollback impact, passing commands, remaining limitations and any decision that needs an owner. Do not claim hosted CI results from local tests. Send sensitive findings only via [private disclosure](SECURITY.md). See [release controls](docs/deployment/release-process.md).
