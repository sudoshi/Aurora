# Hosted synthetic beta

The owner authorized an isolated demo at [aurora.acumenus.net](https://aurora.acumenus.net/login) for internal testers using synthetic cases. HTTPS reached the assigned-account workspace on 2026-12-29 at 17:19 UTC. The redesign, the 43 complete records, the Gemini connection, ClinVar and the example scans went live on 2026-12-30 UTC. Individual participation is controlled by sign-in. The public can reach the sign-in screen. No VPN or IP allowlist is assumed.

## What is running

| Item | Hosted record |
|---|---|
| Current source fingerprint | `37712ea7db794411dc6b678de9ec18f135d8887fc1fe4c6ce3431a98f2832c96` (merge `ff4e8db`) |
| Initial source fingerprint | `898c0df9c6172a88374290e6ac91d82b8f277f6705e6d23f56d4c55d008e04ec` |
| Source | `~/.local/share/aurora-beta-hosted/current` points to the matching `releases/<fingerprint>` directory. The source was frozen from the integrated workspace based on `c0558e0`. No public tag was created. |
| Project | `aurora-beta-hosted`, `docker-compose.beta.yml` and `scripts/hosted-beta.sh` |
| Ingress | Existing DNS and certificate. Apache redirects HTTP to HTTPS, forwards the app and WebSocket upgrades to `127.0.0.1:8085` and supplies the client address. The ingress access logs omit paths and query strings. |
| State | Owner-only `~/.local/state/aurora-beta-hosted/` with `runtime.env`, pre-change vhost copies and protected backup directories |
| Storage | Dedicated PostgreSQL and Redis volumes and private and public application file volumes. No host database or host application storage. |
| Current workspace | Two assigned accounts, eight fictional authors without a usable password, 43 generated patients including the [cardiac case](../interop/cardiac-demo.md), 80 migrations |

## Promotion evidence

### 2026-12-30 UTC, example scans

Release `37712ea7` added the `pacs` gateway and no migration. It was rehearsed on the copy of live data used for ClinVar, with imaging off and then on, after a backup that passed a restore test. On the public address, all 12 listed scans drew in a browser, and all 1,624 other studies on the archive were refused to a signed-in account. Patient, case, study and variant counts did not change. The previous images are kept under `before-37712ea7`.

### 2026-12-30 UTC, ClinVar

Release `c28b274a` followed the same steps: a backup, a restore test and a rehearsal on a restored copy. It added two migrations and the `clinvar` worker. The first live import loaded 4,627,036 entries in 10 minutes 36 seconds. Reanalysis raised no new alerts, and the patient, case, study and variant counts did not change. The previous images are kept under `before-8dd4b4bf`.

### 2026-12-30 UTC, redesign and Gemini

The redesign (`f0676b69`) and the Gemini release (`b4e8832f`) were each rehearsed on a restored copy of the live data, and each followed a backup that passed a separate restore. The first grew the workspace from 33 to 43 patients with `db:seed --class=SyntheticCohortSeeder`, which the initializer does not do for an existing database. Both assigned accounts and all 156 audit rows were unchanged. The second added one table, `app.ai_usage`. After promotion, chat, a chart summary, a decision draft and a variant explanation answered on the public address.

The images of the release before each change are kept under the tags `before-f0676b69` and `before-b4e8832f`.

### 2026-12-29, first handoff release

All 56 checks passed on a fresh rehearsal database. A separate pair of newly assigned non-administrator accounts then completed the [participant workflow](../testing/team-invite.md) in the rehearsal. The [verified pre-change backup](restore-drill.md) and the previous web and PHP images were retained. The change required no migration. Database, Redis and AI images were unchanged. The two data volumes and the private and public file volumes stayed attached.

At 17:53 UTC, all eight services reported healthy, the initializer exited 0, and the public sign-in HTML and ten initial asset responses matched the web image byte for byte. The two initial accounts opened the dashboard and a record, exchanged live typing events through authenticated WebSocket subscriptions and signed out. A fresh backup passed a separate restore. See the [verification record](../testing/verification.md) for checks and limits.

## Assign testers

Use the [coordinator guide and suggested invitation](../testing/team-invite.md) for a two-person session. The [offline worksheet](../testing/Aurora-Beta.html) includes the sample file.

The host operator signs in as `admin@acumenus.net`. The first-use password is the `BETA_ADMIN_PASSWORD` value in the private state file. The second initial account, `reviewer@aurora.example`, uses `BETA_REVIEWER_PASSWORD`. Changing a setting after seeding does not reset a user's password. Treat both accounts as restricted operator fixtures.

1. Use **Administration → Users → New User**. Choose a fictional address, a display alias and only the role the exercise requires.
2. Provide a distinct initial password directly to the tester over an approved private channel. Keep the state file and its other values private. The beta sends no email.
3. Ask the tester to sign in and complete the password change before starting the [worksheet](../testing/beta.md). Add them to the intended case and channel. Verify visibility using the assigned role.
4. Record assignment and end of participation separately from credentials. Disable the account at the agreed end of the exercise.

## Check health

As the deployment account, use these commands from the frozen source.

```bash
cd "$HOME/.local/share/aurora-beta-hosted/current"
scripts/package-beta.py --verify "$(pwd -P)"
scripts/hosted-beta.sh status
scripts/hosted-beta.sh check
scripts/hosted-beta.sh metrics
curl -fsS https://aurora.acumenus.net/api/health/ready
```

The initializer should exit with code 0. Database, cache, PHP, worker, scheduler, Reverb, AI and web should remain healthy. Allow one scheduler minute on a new startup. A green probe does not test a user's session. Use two separately assigned browsers for a live presence check. The [launch check](../../e2e/hosted-smoke.cjs) uses the original two operator accounts and signs them out. Use it only during an approved initial handoff before those accounts have active work.

## The AI model

Abby uses Google Gemini (`gemini-4-hydrogen`). The key is `BETA_GEMINI_API_KEY` in the private `runtime.env`. Only the AI service receives it, and only that service and the web server can reach the internet.

- **Turn it off:** empty the value, then run `scripts/hosted-beta.sh build` and `up`. Every model feature goes back to its disabled notice.
- **Limits:** 500 requests and 2,000,000 tokens a day for the whole site. **Administration → AI providers** shows today's use.
- **Terms:** a free-tier key lets Google use the content to improve its products. Link billing to the Google project before wider use, and never send real patient data on this key.

## ClinVar

`BETA_CLINVAR_ENABLED=true` in the private `runtime.env` starts the `clinvar` worker. It is the only job runner that can reach the internet, and it serves only the ClinVar queue. It downloads two public files from NCBI (about 660 MB). Nothing about Aurora or its patients is sent.

- **Refresh:** every Tuesday at 06:00 UTC, or **Genomics → ClinVar reference → Full sync** as an administrator. Tracked variants are compared with the new release at 09:00 UTC.
- **Time:** the first import of 4.6 million entries took 11 minutes in rehearsal. A repeat takes about 3, because only changed entries are written. Until an import commits, searches use the previous release.
- **Space:** about 3 GB in the database and 135 MB in each backup.
- **Turn it off:** set the value to `false`, run `scripts/hosted-beta.sh stop`, then `up`. Entries already stored stay searchable.
- **Housekeeping:** each import ends by refreshing the table's statistics. Without that, broad searches took 5 to 12 seconds instead of about one.

## Example scans

`BETA_IMAGING_ENABLED=true` starts the `pacs` gateway, which serves the OHIF viewer and 12 public scans. Each belongs to a different person than the synthetic patient, and the study page says so. The list is `backend/resources/imaging/example-scans.json`, with the source and licence of each scan.

The scans are stored on an Orthanc server shared with other projects, which also holds studies that must never be shown here. Three separate checks prevent that:

1. The web server asks Laravel before every image request. Only a signed-in, active account and a listed scan pass.
2. The gateway has its own copy of the list, built into its image, and refuses everything else, even if Aurora is at fault.
3. The gateway accepts only reads of one study at a time. Searching by name, browsing, uploads and Orthanc's own interface are not reachable.

Only the gateway holds the Orthanc login. It publishes no port.

- **Settings** in the private `runtime.env`: `BETA_IMAGING_ENABLED`, `BETA_ORTHANC_UPSTREAM` (origin only, such as `http://host.docker.internal:8042`) and `BETA_ORTHANC_AUTH` (base64 of `user:password`). Then run `build` and `up`. The first build compiles the viewer, which takes several minutes.
- **Change the scans:** edit the list, run `scripts/fetch-example-scans.py`, look at every image, then add them with `scripts/load-example-scans.py`. Both keep existing studies. Check the licence and that the download is complete: some copies already on the server had missing slices and were not used.
- **Check the gateway:** `docker/beta/test-pacs.sh` uses a stand-in archive.
- **Turn it off:** set the value to `false`, run `stop`, then `up`. Study pages return to saying that no images are stored.

## Backup and recovery

Run the following from the same directory during a quiet period. Check disk capacity and access to the matching private state and release first.

```bash
scripts/hosted-beta.sh backup
scripts/hosted-beta.sh restore-test
```

The second command creates a new PostgreSQL instance with no network, checks the latest backup there, then removes only that disposable instance. Keep private settings separately. See [restore limits](restore-drill.md), [monitoring](beta-monitoring.md) and [rollback](rollback.md). Local copies do not cover loss of the host.

## Boundaries

- Port 8085 immediately serves internet traffic through Apache. Do not use it for a rehearsal, development server or the historical Compose stack.
- Use an independent project, port and state directory for [fixture tests](beta.md). Do not aim Playwright fixtures, seed resets or benchmarks at this site.
- Keep real accounts, clinical data, storage, exchange peers, OIDC and outbound messaging disconnected. The shared PACS may be reached only through the [example scan gateway](#example-scans). Google Gemini receives synthetic records only. NCBI is used only to download ClinVar. Do not copy a legacy environment file.
- The launch authorization covered this site and release. Use the [release process](release-process.md) for a later change, and the [operator checklist](ga-operator-checklist.md) for separate connected-site decisions.
