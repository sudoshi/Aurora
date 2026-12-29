# Two-instance federation smoke test

Runs two separate synthetic Aurora instances and proves that one can query the other
through their relays.

```bash
python3 federation/integration/smoke.py
```

You need Docker Compose and Python 3.11 or later. The first run downloads base images
and packages. The script exits 0 and prints `PASS` when every check succeeds. `--keep`
leaves the stack running and prints the command that removes it.

## What it runs

```
a-db -- a-app -> [a-snapshot] -> a-relay <== peering ==> b-relay <- [b-snapshot] <- b-app -- b-db
```

- Each instance has its own PostgreSQL server, built with Aurora's real migrations.
- `federation:export-snapshot` writes each snapshot from that database.
- Each relay is the real service from `federation/`, and mounts only its own
  instance's snapshot, read-only.

Each run uses a new Compose project name, and removes its containers, networks and
volumes afterwards. Signing keys and tokens are created inside the relay containers and
disappear with them. The databases have no password, because only the paired app
container can reach them. Two local images remain for faster reruns:
`aurora-federation-smoke-php:local` and `aurora-federation-smoke-relay:local`.

## What a pass proves

| Boundary | Evidence |
|---|---|
| Separate databases | The two PostgreSQL clusters have different system identifiers |
| Export is denied by default | The command fails and leaves no file until it is enabled |
| Only approved sources are exported | A similar `tcia` group in instance a is absent from its snapshot |
| Identifiers and free text stay behind | Marker values in names, MRNs, identifiers, condition names and variants are absent from both snapshots |
| Relays cannot reach a database | Connections from both relays to both databases fail |
| Nothing is exposed outside the stack | No ports are published, and a connection from each relay to a public address fails |
| Registration alone gives no access | A registered peer without `allowed_inbound` gets no answer |
| Answers are aggregates | 12 matches are reported as 10, with no patient rows |
| Small groups are hidden | 3 matches produce no aggregate |
| Withdrawal takes effect | After patients are deleted and the export is rerun, the running relay reports the lower count |
| Queries are audited | Instance a logs the refused query and both answered ones |

Rejection of forged, replayed and altered messages is covered by `federation/tests/`,
not by this test.

## With the AI service

```bash
python3 federation/integration/smoke_ai.py
```

This adds each instance's real AI service, built from `ai/Dockerfile`, and sends queries
to `POST /api/ai/similarity/federated`. It uses the same databases, exporter and relays
in a new Compose project, takes the same `--keep` option, and leaves one more local image,
`aurora-federation-smoke-ai:local`.

```
a-db -- a-ai -> [a-local] -> a-relay <== peering ==> tap <==> b-relay <- [b-local] <- b-ai -- b-db
```

The tap forwards messages between the relays unchanged and records them, so the test
checks what actually left each instance.

| Boundary | Evidence |
|---|---|
| Off by default | Without `FEDERATION_ENABLED`, the status is `disabled`, local search works and no message is sent |
| Only approved patients are queried | A patient from an unapproved source gives `not_approved`, and no message is sent |
| Only coded filters are accepted | A free-text condition is refused with 422, and no message is sent |
| Answers are aggregates | Instance a's 12 matches come back as 10, with no patient rows |
| Small groups are hidden | Instance b's 3 matches produce no aggregate |
| Model versions match | The aggregate names the encoder version stored with b's fingerprint. After that version is changed, a refuses the query |
| Local rows stay separate | `results` holds only b's own patients, and `remote_results` is 0 |
| Names, free text and patient ids stay behind | Marker values and ids are absent from the aggregate, every recorded message and all service logs |
| Queries hold only the expected fields | Each contains the vector, its model name, filters and routing fields |
| Instances are isolated | Neither AI service can reach the other instance or a public address, and neither relay can reach the other's AI service |
| Failures keep local results | A model mismatch or a stopped relay gives `unavailable`, and local matches are still returned |

A query does carry the patient's fingerprint vector, which is derived from their record.
The test does not measure what a peer could infer from it.

The internal AI API requires its own service token. A relay token grants no access to
the patient API. The drill checks the service boundary with separate credentials.
See the [service access guide](../ai/service-access.md). Restrict connectivity to
the necessary directions in a connected deployment as well.

## What it does not prove

- **TLS.** Relay traffic here is plain HTTP on a private Docker network.
- **The user interface or Laravel's AI proxy.** `smoke.py` queries the relay API, and
  `smoke_ai.py` queries the AI service, both directly.
- **Fingerprint encoding.** Test vectors are written directly to the database, so
  whether real vectors find clinically similar patients is not tested.
- **Production images.** The test builds its own images from the same source and locked
  dependencies. Its PHP CLI image installs runtime packages only and boots Laravel
  without the Scribe development package.
- **Separate hosts, load, or upgrades.** Everything runs on one machine with a few
  dozen patients.
