# Run the synthetic beta

Use this procedure for a private demonstration, acceptance test or CI run. The standalone stack installs a fresh synthetic database. No shared Aurora, Parthenon, OMOP or Orthanc installation is required. For the deployed HTTPS workspace use [the hosted guide](hosted-beta.md). The local commands here must stay on a separate port and project.

## Prerequisites

- Docker Engine and Compose v2 with `up --wait`, Bash, curl, OpenSSL and GNU coreutils. Verify `docker info` and `docker compose version` as the account that will own the project.
- Allow network access for downloading the base images and locked dependencies during the build. The application services use a private network at runtime.
- For automated browser checks, install Node 22 LTS with npm, the E2E dependencies and Playwright Chromium. Use a dedicated fixture project. Browser tests write examples and can change account state.
- Use a clean working copy or reviewed source archive. Keep shared environment files, dumps, keys and host storage outside build inputs.

## First start

From the repository root, optionally choose a different project, state directory and high loopback port. Use a distinct set of all three for each instance. Keep those settings in the same shell for subsequent commands.

```bash
export AURORA_BETA_PROJECT=aurora-beta-demo
export AURORA_BETA_STATE="$HOME/.local/state/aurora-beta-demo"
export AURORA_BETA_PORT=8185
scripts/beta.sh init
scripts/beta.sh validate
scripts/beta.sh build
scripts/beta.sh up
scripts/beta.sh check
scripts/beta.sh status
scripts/beta.sh metrics
```

Without overrides the project is `aurora-beta`, the state directory is `$XDG_STATE_HOME/aurora-beta` or `~/.local/state/aurora-beta`, and the address is `http://127.0.0.1:8185`. Visit `/login` at that address. Use the exact host for Reverb. Port 8085 is reserved for an existing public reverse proxy. Do not use it for a fixture.

`init` generates private settings once using a restrictive umask. The configuration is `runtime.env` inside the state directory. The script uses that file and `docker-compose.beta.yml` explicitly. Avoid plain `docker compose up`, which selects a different stack. Never paste expanded Compose configuration, the state file, browser state or traces into a report.

`up` waits for the database and Redis, runs the guarded initializer, then starts the PHP API, worker, scheduler, Reverb, AI and web services. The initializer exits successfully after migration and seeding. Other containers should become healthy. Allow the first scheduler minute for heartbeats. A populated fixture keeps its users and saved work on subsequent starts.

## Accounts

| Account | Purpose | Private setting used at first creation |
|---|---|---|
| `admin@acumenus.net` | Local operator, setup and administrative tests | `BETA_ADMIN_PASSWORD` |
| `reviewer@aurora.example` | Second browser profile and ordinary team workflows | `BETA_REVIEWER_PASSWORD` |

Only the operator should read these values in the protected local state file. Use the reviewer for ordinary checks. Keep administrator access with the operator. For additional testers, create individual accounts in **Administration → Users**, choose the least role needed and provide an initial password through the approved private channel. Use fictional addresses. Public registration and external password delivery are disabled. A required password change must be completed before continuing. Changing a seed value after initialization leaves the existing password unchanged.

## Validate the running stack

```bash
npm ci --prefix e2e
(cd e2e && npx playwright install chromium)
node e2e/check-api.cjs
scripts/beta.sh contracts
scripts/beta.sh test
scripts/beta.sh baseline
```

To include the optional [cardiac board](../interop/cardiac-demo.md), run the following commands on the synthetic workspace. The installation adds a fictional patient, a case and a scheduled session. It preserves edits to an existing demo case.

```bash
scripts/beta.sh cardiac-demo
AURORA_BETA_CARDIAC=1 scripts/beta.sh test
```

The browser suite creates test data, including users, messages and cases. Run it on a dedicated rehearsal project. Run the baseline after the main suite. It exercises concurrent clients and reports timing. `test` and `baseline` refuse a non-local origin. For a human walkthrough use the [tester guide](../testing/beta.md). The [metrics guide](metrics.md) explains the private probes and unavailable external services.

## Upgrade a test installation

1. Pause testers and record the project, source revision, public asset build and image IDs. Keep the original state directory private.
2. Run `scripts/beta.sh backup` followed by `scripts/beta.sh restore-test`. Save the reported counts, checksums and time in the run log.
3. Review pending migrations against the [release notes](release-process.md). Back up the current source and image references before replacing either.
4. Rebuild from the reviewed source, run `up` and repeat `check`, `status`, `metrics`, `contracts` and the critical browser flows. Verify saved work survives.
5. Use `scripts/beta.sh stop` to stop this project. It retains the named volumes. Keep test and demonstration projects separate.

## If a check fails

| Symptom | Next check |
|---|---|
| Port is occupied | Choose another free port and new project/state directory before initialization. Changing only the shell variable after initialization has no effect. |
| Initializer exits nonzero | Inspect its local log for the failing migration or missing reviewer. Preserve the volumes. Use a new project for another clean rehearsal. |
| Web ready but worker unhealthy | Check Redis and both heartbeats. Confirm the scheduler and worker are running and the worker listens on `default,genomics,imaging`. |
| Live messages delayed | Verify the host matches the build and follow the [Reverb guide](realtime-reverb.md). |
| Missing AI answers, images or remote matches | Expected in the synthetic profile. Verify the unavailable message and successful manual workflow. |
| Restore fails | Keep the prior backup and source. Review [restore checks](restore-drill.md) before another upgrade. |

Do not point a demo at a real database to populate it. See the [operator checklist](ga-operator-checklist.md) for actions requiring separate approval.
