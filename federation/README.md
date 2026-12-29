# Federation relay

Exchanges aggregate cohort answers between Aurora instances. Answering peers is
off by default, and no patient-level rows are returned by `/federation/respond`.

## Enable an instance

1. Create a signing key. Run this from the service directory, and keep the
   private file out of git. It prints the public key to give to peers.

   ```bash
   (umask 077; python -c "
   import sys
   from crypto import generate_institution_keypair
   private, public = generate_institution_keypair()
   open(sys.argv[1], 'x').write(private.hex())
   print(public.hex())" /secure/path/signing.key)
   ```

2. Export a de-identified cohort snapshot from Aurora. Exporting is off until it
   is enabled and each patient source (`clinical.patients.source_type`) is approved
   in the backend environment:

   ```bash
   FEDERATION_EXPORT_ENABLED=true
   FEDERATION_EXPORT_APPROVED_SOURCES=synthetic
   FEDERATION_EXPORT_PATH=/secure/path/cohort.json
   ```

   ```bash
   php artisan federation:export-snapshot --representation=clinical \
     --source=synthetic --approved-by="Name of approver"
   ```

   The file holds one fingerprint vector per patient, age (90+ top-coded),
   ICD-10 and SNOMED codes, and gene symbols. Condition names and variant text are
   left out because they are free text. The file is still patient-level data: it is
   written with mode 0600 and belongs only on this institution's servers. The relay
   must be able to read it. It picks up a new export without a restart.

3. Set the configuration. The service refuses to start if any required value is
   missing.

   | Variable (`FEDERATION_` prefix) | Purpose |
   |---|---|
   | `INSTITUTION_ID` | This instance's ID, as peers register it |
   | `SIGNING_KEY_PATH` | Private key file from step 1 |
   | `LOCAL_API_TOKEN` | Secret that local callers send as `X-Federation-Token` |
   | `RESPOND_ENABLED` | `true` to answer peers |
   | `LOCAL_COHORT_PATH` | Snapshot file from step 2 |
   | `AUDIT_LOG_PATH` | Optional JSONL audit file |
   | `MIN_K_ANONYMITY` | Suppression threshold, 5 or higher |
   | `RESPOND_SIMILARITY_THRESHOLD` | Minimum cosine similarity to count as a match (0.7) |
   | `RESPOND_RATE_LIMIT_PER_HOUR` | Queries allowed per peer (60) |

## Register a peer

Each side registers the other. `allowed_inbound` lists what that peer may ask of
your data. It defaults to nothing.

```bash
curl -X POST http://localhost:8200/federation/peers/register \
  -H "X-Federation-Token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"id": "partner", "name": "Partner Hospital", "endpoint_url": "https://partner.example/",
       "public_key": "<hex>", "allowed_inbound": ["similarity"]}'
```

## Query

`/federation/similarity` needs `embedding_model`, and it must equal the peer's
snapshot model, for example `fingerprint:clinical:v1.0`. Peers refuse anything else,
because the clinical, genomic and volumetric vectors are not comparable. Condition
filters use codes (`ICD10CM:C43.9`) and genomic filters use gene symbols (`BRAF`).

Answers arrive in `aggregates`. `results` is empty, since peers send no patient rows.

## Try it locally

This starts two relays on 127.0.0.1 with temporary keys and synthetic patients, runs
a query each way, then deletes everything.

```bash
cd federation && pip install -r requirements.txt && python -m examples.two_peers
```

## What a peer receives

- Nothing distinguishable from "no matches" when fewer than k patients match.
- Counts floored to a multiple of k, with smaller cells dropped.
- Mean similarity rounded to 0.05, and ten-year age bands topped at 90+.

## Limits

- The service does not terminate TLS or enforce `FEDERATION_REQUIRE_MTLS`. Put it
  behind a proxy that does before connecting a real peer. Queries carry a patient
  embedding.
- Replay and rate limits are held in memory, so run a single worker.
- Condition labels leave as written in the snapshot. The Aurora exporter writes codes
  only; do the same if you build a snapshot another way.
