# Aurora Federation Guide

Federation lets Aurora instances ask each other how many similar patients they have,
without sharing patient records. It is **off by default**, and nothing is shared until
an operator enables each step below.

Setup commands and settings are in [`federation/README.md`](../../federation/README.md).

## How it works

```
 Institution A                               Institution B
 Aurora -> relay A  -- signed query -->  relay B -> snapshot file
 Aurora <- relay A  <- signed aggregate --  relay B
```

1. Institution B exports a de-identified snapshot of approved patient sources with
   `php artisan federation:export-snapshot`. Its relay reads that file and never
   connects to the clinical database.
2. Each institution registers the other's relay URL and Ed25519 public key.
3. A's relay sends a signed query containing a fingerprint vector and filters.
4. B's relay checks the signature, the permission granted to A and the rate limit,
   then computes an aggregate and records the decision in its audit log.
5. A's relay verifies B's signature and returns the aggregate.

## What must be switched on

| Control | Where | Default |
|---|---|---|
| Snapshot export | `FEDERATION_EXPORT_ENABLED` (backend) | off |
| Patient sources allowed in the export | `FEDERATION_EXPORT_APPROVED_SOURCES` (backend) | none |
| Named approver for each export | `--approved-by`, recorded in the Laravel log | required |
| Answering peers | `FEDERATION_RESPOND_ENABLED` (relay) | off |
| What each peer may ask | `allowed_inbound` at registration | nothing |

`--approved-by` records a name. It does not verify who typed it.

## What leaves the institution

- **In a query:** one patient's fingerprint vector, any filters and the vector's model
  name. There is no patient ID, but the vector is derived from that patient's record.
- **In an answer:** a patient count, mean similarity, and counts by diagnosis code and
  ten-year age band. Counts are floored to a multiple of k (at least 5) and smaller
  groups are left out. Too few matches looks the same as none.

Patient rows, names, record numbers, dates and free text are not sent.

## Security controls

| Layer | Mechanism |
|---|---|
| Integrity and authentication | Ed25519 signature on every query and answer |
| Replay | Single-use query IDs, two-minute time window |
| Authorization | Registered peers only, with per-peer query permissions |
| Abuse | Hourly query limit per peer |
| Local access | `X-Federation-Token` on query and peer admin endpoints |
| Audit | Outcome, peer and payload digest for each inbound query |

To cut off a peer, delete it from the registry:
`DELETE /federation/peers/{id}`.

## Not implemented

Do not connect a real partner institution until the first item is in place.

- **TLS is not enforced by the relay.** `FEDERATION_REQUIRE_MTLS` has no effect. Use a
  proxy that terminates mutual TLS.
- There is no broker, per-case consent flag, admin screen or free-text case matching.
- Snapshots are not refreshed automatically. Re-run the export to update or withdraw
  patients.
