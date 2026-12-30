---
id: federation
title: Federation
section: Interoperability
order: 940
status: disconnected
summary: Cross-institution similarity and cohort aggregate queries over de-identified snapshots with Ed25519 signing and k-anonymity floors.
---

## Purpose

Federation allows multiple independent Aurora deployments to query whether similar patients exist at peer institutions without sharing patient-level rows or protected health information (PHI). A dedicated relay service (`federation/relay.py`) signs outbound queries and inbound responses with Ed25519, computes disclosure-safe aggregates over an exported de-identified cohort snapshot (applying Health Insurance Portability and Accountability Act (HIPAA) Safe Harbor age top-coding at 90 years [1]), and suppresses or floors every count below a minimum k-anonymity threshold of 5 [2]. Federation is switched off by default and disconnected in the synthetic beta environment.

## Using it

1. Keep federation disabled during synthetic beta testing (`FEDERATION_EXPORT_ENABLED=false` and `FEDERATION_RESPOND_ENABLED=false`).
2. To participate as a responding institution in a connected deployment, configure `FEDERATION_EXPORT_ENABLED=true`, list approved `clinical.patients.source_type` values in `FEDERATION_EXPORT_APPROVED_SOURCES`, and run `php artisan federation:export-snapshot --representation=<clinical|genomic|volumetric> --source=<source_type> --approved-by=<name>`.
3. Configure the federation relay with the institution ID, 32-byte hex Ed25519 private signing key (`FEDERATION_SIGNING_KEY_PATH`), local API token (`FEDERATION_LOCAL_API_TOKEN`), snapshot path (`FEDERATION_LOCAL_COHORT_PATH`), and an external reverse proxy enforcing mutual TLS (mTLS).
4. Register trusted peer institutions with their Ed25519 public keys and explicit `allowed_inbound` query types (`similarity` or `aggregate_stats`).
5. Trigger federated similarity queries through the AI similarity service (`POST /api/ai/similarity/federated`), which calls the local relay and validates every returned aggregate before surfacing it.

## Data

- **Exported local snapshot (`cohort.json`, file mode `0600`):** produced by `FederationSnapshotExporter` from `clinical.patients`, `clinical.patient_fingerprints`, `clinical.conditions`, and `clinical.genomic_variants`. Each exported patient entry contains strictly four allowlisted fields:
  - `embedding`: 256-dimensional float vector from one uniform `encoder_version`
  - `age`: integer top-coded at 90 (Health Insurance Portability and Accountability Act (HIPAA) Safe Harbor category for ages 90 and older)
  - `conditions`: regex-validated International Classification of Diseases, 10th Revision (`ICD10`/`ICD10CM`) or Systematized Nomenclature of Medicine (`SNOMED`) codes only (no free text)
  - `genomics`: regex-validated gene symbols matching `[A-Z][A-Z0-9-]{1,14}` only
- **Aggregate response (`AggregateResult` / `PeerAggregate`):** `suppressed` (boolean), `k_threshold` (integer at least 5), `patient_count` (multiple of `k_threshold` or `0`), `embedding_model`, `mean_similarity` (coarsened to 0.05 steps or null), `condition_counts`, and `age_band_counts` (10-year bands `0-9` through `80-89`, plus `90+`).

## Method

### Snapshot export

`FederationSnapshotExporter::export` fails closed unless `FEDERATION_EXPORT_ENABLED` is true, `--approved-by` is non-empty, every requested `source_type` is in `FEDERATION_EXPORT_APPROVED_SOURCES`, all matching fingerprints share a single `encoder_version`, and the cohort meets `min_patients` (floor 5). Before writing, `assertNoIdentifiers` verifies that no patient medical record number (MRN) or identifier string leaks into any condition or gene field, shuffles patient order, writes a temporary file with mode `0600`, and atomically renames it to `cohort.json`.

### Inbound aggregate computation and disclosure control

When a peer sends a signed `QueryEnvelope` to `POST /federation/respond`, `federation/relay.py` verifies the peer's active registration, `target_institution_id`, Ed25519 signature over canonical sorted JSON (`canonical_bytes`), replay freshness (`MAX_CLOCK_SKEW_SECONDS = 120` seconds, single-use `query_id`), `allowed_inbound` permission, and hourly rate limit (`respond_rate_limit_per_hour = 60`). It then calls `compute_aggregate` in `federation/cohort.py`:

```text
k = max(configured_k, 5)
matched = [p in snapshot where p matches age_range, conditions, and genomics]

if query_type == "similarity":
    require payload.embedding_model == snapshot.embedding_model
    require len(payload.embedding) == dim(snapshot) and any(payload.embedding)
    matched = [p in matched where cosine(payload.embedding, p.embedding) >= similarity_threshold]
    # default similarity_threshold = 0.70

if len(matched) < k:
    return AggregateResult(suppressed=True, k_threshold=k, patient_count=0)

patient_count   = (len(matched) // k) * k
mean_similarity = round(round(mean(scores) / 0.05) * 0.05, 2)
safe_count(c)   = (c // k) * k   for every cell with c >= k; drop cells with c < k
```

Every inbound decision is written to the relay's JSONL audit log (`payload_sha256` digest only, never raw query contents) before the Ed25519-signed response is returned.

### Outbound client validation

On the requesting side, `ai/app/services/federation_client.py` (`query_federation`) disables environment HTTP proxies (`trust_env = False`), authenticates to the local relay with `X-Federation-Token`, and validates every returned `PeerAggregate`: rejecting any entry where `suppressed` is not `False`, `k_threshold < 5`, `patient_count < k_threshold`, any count is not a multiple of `k_threshold` or exceeds `patient_count`, condition or age-band keys fail strict regex validation, or `embedding_model` does not match `fingerprint:clinical:{encoder_version}`.

### Worked example

Executed directly via `federation/cohort.py::compute_aggregate` (`PYTHONPATH=federation ai/.venv/bin/python`) on a synthetic 8-patient cohort (`embedding_model = "fingerprint:clinical:v1.0"`, `k = 5`, `similarity_threshold = 0.70`) where 7 patients have cosine similarity at least `0.70` (ages `54, 58, 52, 55, 59, 93, 64`; 7 with `C34.90`, 5 with `I10`; 5 with `EGFR`, 2 with `KRAS`) and 1 patient scores below `0.70`:

- **Unfiltered similarity query (`[1, 0, 0, 0]`):** 7 patients match (`>= 5`), returning `suppressed = False`, `k_threshold = 5`, `patient_count = 5` (7 floored to a multiple of 5), `mean_similarity = 0.85` (coarsened to 0.05), `condition_counts = {"c34.90": 5, "i10": 5}`, and `age_band_counts = {"50-59": 5}` (the single `60-69` patient and single `90+` patient are dropped because each cell count is below 5).
- **Filtered query (`genomics = ["KRAS"]`):** 2 patients match (`< 5`), returning `suppressed = True`, `k_threshold = 5`, `patient_count = 0`, `mean_similarity = None`, `condition_counts = {}`, and `age_band_counts = {}`.

## Interpretation

Federation returns institution-level cohort summaries, never individual patients. A `suppressed` or omitted peer means either zero matches or between `1` and `k - 1` matches at that institution. Floored counts (`5`, `10`, `15`) indicate lower bounds within `[reported, reported + k - 1]`.

## Limits

- **Disconnected in synthetic beta:** snapshot export (`FEDERATION_EXPORT_ENABLED=false`) and inbound query responses (`FEDERATION_RESPOND_ENABLED=false`) are disabled by default, and no peer institutions are connected.
- Mutual TLS (mTLS) is not terminated by the FastAPI relay process itself (`federation/relay.py` explicitly notes that a separate reverse proxy must enforce mTLS on peer traffic).
- Replay protection and rate limiting (`RequestGuard`) live in process memory; the relay must run as a single worker process so duplicate `query_id` values cannot bypass replay checks across workers.
- Maximum fan-out is capped at `max_query_fan_out = 10` peers (from up to `max_peers = 50` registered peers) with a `30` second relay timeout.
- Patients with no `source_type` on `clinical.patients` can never be exported into a federation snapshot, and flooring counts to multiples of `k` [2] plus Safe Harbor age top-coding [1] does not by itself confer formal differential privacy or eliminate membership inference from high-dimensional embeddings.

## Access and audit

Snapshot export is an administrator CLI command (`php artisan federation:export-snapshot`) requiring explicit configuration flags and `--approved-by`. Local relay query and peer-management endpoints require the `X-Federation-Token` shared secret once a signing key or responder is configured. Inbound peer queries require active peer registration, Ed25519 signature verification, per-peer `allowed_inbound` permission, and pass through `envelope.audit` (writing timestamp, outcome, peer ID, `query_id`, `query_type`, `payload_sha256`, and `suppressed` before returning). Outbound calls from the AI service (`POST /api/ai/similarity/federated`) require authenticated service access.

Related pages: [Patient fingerprint](/handbook/patient-fingerprint), [Similar patient search](/handbook/similar-patient-search), [Beacon v2](/handbook/beacon-v2), [Data handling and threat model](/handbook/data-handling-and-threat-model).

## References

1. U.S. Department of Health and Human Services. *Standards for Privacy of Individually Identifiable Health Information: De-identification of Protected Health Information (HIPAA Safe Harbor)*, 45 CFR 164.514(b)(2).
2. Sweeney L. k-Anonymity: a model for protecting privacy. *International Journal of Uncertainty, Fuzziness and Knowledge-Based Systems*. 2002;10(5):557-570. doi:10.1142/S0218488502001648.

## Implementation sources

- `backend/config/federation.php` (`federation.export`)
- `backend/app/Console/Commands/ExportFederationSnapshot.php` (`ExportFederationSnapshot`)
- `backend/app/Services/Federation/FederationSnapshotExporter.php` (`FederationSnapshotExporter`)
- `federation/cohort.py` (`compute_aggregate`, `CohortSnapshot`, `AggregateResult`)
- `federation/relay.py` (`federation_respond`, `federation_query`, `federated_similarity`)
- `federation/envelope.py` (`QueryEnvelope`, `RequestGuard`, `signed`, `is_authentic`, `audit`)
- `federation/crypto.py` (`sign_message`, `verify_signature`, `validate_peer_certificate`)
- `federation/config.py` (`FederationSettings`)
- `ai/app/services/federation_client.py` (`query_federation`, `PeerAggregate`)
