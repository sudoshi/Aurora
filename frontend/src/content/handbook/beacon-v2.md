---
id: beacon-v2
title: Beacon v2
section: Interoperability
order: 930
status: disconnected
summary: GA4GH Beacon v2.0.0 genomic variant discovery API with opt-in consent filtering, k-anonymity suppression, and disclosure logging.
---

## Purpose

The Global Alliance for Genomics and Health (GA4GH) Beacon v2 protocol lets external researchers query whether a genomic variant appears in an institution's cohort without exposing patient-level records [1]. Aurora implements the Beacon v2.0.0 `genomicVariant` entry type with strict opt-in patient consent, a minimum k-anonymity group floor of 5 patients, count rounding to prevent differencing attacks, and mandatory disclosure logging. In the synthetic beta deployment (`beta.synthetic = true`), all Beacon endpoints are switched off and return HTTP 404.

## Using it

1. Keep `BETA_SYNTHETIC` enabled during synthetic beta testing; Beacon endpoints remain unavailable until connected production mode is explicitly enabled by an administrator.
2. When deploying a connected institution, record per-patient Beacon opt-in consent through the `discovery:consent` administration workflow described in [Discovery consent and disclosures](/handbook/discovery-consent-and-disclosures).
3. Enable the Beacon service in backend configuration (`services.beacon.enabled = true`, with `beta.synthetic = false`) and optionally raise `services.beacon.k_anonymity` above the floor of 5.
4. External Beacon clients discover capabilities via `/api/beacon/info`, `/api/beacon/service-info`, `/api/beacon/configuration`, `/api/beacon/map`, `/api/beacon/entry_types`, and `/api/beacon/filtering_terms`, then query variants at `/api/beacon/g_variants`.

## Data

- **Query inputs (`GET /api/beacon/g_variants`):** `referenceName` (chromosome or RefSeq accession), `start` (0-based coordinate), `referenceBases`, `alternateBases`, `assemblyId` (normalized via `GenomeBuild::normalize`), optional `requestedGranularity` (`boolean` or `count`), and optional `filters`.
- **Supported filtering terms (`BeaconFilters`):** exactly three coarse ontology terms are accepted:
  - `NCIT:C16576` (Female)
  - `NCIT:C20197` (Male)
  - `SO:0001483` (Single nucleotide variant)
- **Underlying tables:** `clinical.genomic_variants` joined against consented patient IDs from `app.discovery_consent_events` (channel `beacon`) and `clinical.patients` (when sex filters apply); every answered query writes to `app.discovery_disclosures`.
- **Output (`responseSummary`):** `exists` (boolean) and, when `granularity = "count"`, `numTotalResults` (integer multiple of `k` or `0`). No individual variant records or patient identifiers are ever returned.

## Method

`BeaconController::gVariants` validates query parameters and clamps `requestedGranularity` strictly to `boolean` or `count` (any request for `record` or `aggregated` granularity is downgraded or rejected; Aurora never returns record-level Beacon payloads). `BeaconService::queryGVariants` then executes six steps:

1. **Consent filter:** restricts `clinical.genomic_variants` to `patient_id IN DiscoveryConsent::grantedPatientIds(DiscoveryChannel::BEACON)`.
2. **Coordinate and chromosome normalization:** converts 0-based Beacon `start` to 1-based `position = start + 1`. Normalizes `referenceName` by stripping leading `chr` or mapping RefSeq accessions (`NC_000023.*` to `X`, `NC_000024.*` to `Y`, `NC_012920.*` to `MT`, and `NC_0000{n}.*` to `{n}`). Unrecognized `assemblyId` values match nothing.
3. **Coarse filter validation (`BeaconFilters::apply`):** accepts only `NCIT:C16576`, `NCIT:C20197`, and `SO:0001483`; any unknown filter throws `UnsupportedBeaconFilterException`, returning an error rather than silently ignoring the filter.
4. **Distinct patient count:** counts distinct `patient_id` values (`distinct()->count('patient_id')`) so repeated uploads for the same patient never inflate cohort size.
5. **k-anonymity threshold and rounding:** sets `k = max(5, config('services.beacon.k_anonymity'))` in non-test environments (`MINIMUM_GROUP = 5`).

```text
disclosed = (count >= k)
exists    = disclosed

if granularity == "count":
    numTotalResults = count - (count mod k)    if disclosed
    numTotalResults = 0                        otherwise
```

6. **Fail-closed disclosure log:** calls `DisclosureLog::beaconAnswer($disclosed)` before returning the JSON response. If the disclosure log write fails, the exception aborts the response.

### Worked example

Executed against `BeaconService::chromosome` and the rounding rule in `BeaconService::queryGVariants` using PHP with `k = 5`:

- Chromosome normalization: `NC_000007.14` maps to `7`, `refseq:NC_000023.11` maps to `X`, `NC_012920.1` maps to `MT`, and `chr17` maps to `17`.
- A Beacon query with `start = 140753335` searches `clinical.genomic_variants.position = 140753336`.
- Distinct consented patient count responses at `k = 5`:

| Distinct consented patients (`count`) | `exists` | `numTotalResults` (`count` granularity) |
|---|---|---|
| `0` | `false` | `0` |
| `4` | `false` | `0` |
| `5` | `true` | `5` |
| `7` | `true` | `5` |
| `10` | `true` | `10` |
| `14` | `true` | `10` |

Both `0` and `4` matching patients return `exists = false` and `numTotalResults = 0`, and both `5` and `7` return `numTotalResults = 5`, blocking single-patient isolation by subtracting two filtered queries.

## Interpretation

A `false` answer (`exists = false`, `numTotalResults = 0`) means fewer than `k` Beacon-consented patients carry the queried variant (anywhere from 0 to `k - 1` patients), not necessarily zero patients in the institution. Likewise, a count of `5` represents between `5` and `9` distinct consented patients when `k = 5`.

## Limits

- **Disconnected in synthetic beta:** `RequireDiscoveryEnabled:beacon` rejects every `/api/beacon/*` request with HTTP 404 whenever `config('beta.synthetic')` is true or `config('services.beacon.enabled')` is not true.
- Only the `genomicVariant` entry type is implemented; Beacon v2 `individuals`, `biosamples`, `cohorts`, `datasets`, `analyses`, and `runs` endpoints are not implemented.
- Granularity is capped at `boolean` and `count`; `record` and `aggregated` Beacon v2 granularities are never returned.
- Only three filtering terms (`NCIT:C16576`, `NCIT:C20197`, `SO:0001483`) are supported; HPO phenotype filters, age filters, and clinical disease filters are rejected.
- Variant queries match exact `chromosome`, `position`, `ref_allele`, `alt_allele`, and `genome_build` values; range queries (`end`), bracketed structural variant queries, and gene-symbol queries are not implemented.

## Access and audit

Beacon routes under `/api/beacon/*` are public GA4GH discovery endpoints with no user authentication, protected by `RequireDiscoveryEnabled:beacon` and rate-limited on `/api/beacon/g_variants` to 60 requests per minute (`throttle:60,1`). Every variant query records either `answered_yes` or `answered_no` in `app.discovery_disclosures` (channel `beacon`, direction `inbound`) before the response leaves the server.

Related pages: [Discovery consent and disclosures](/handbook/discovery-consent-and-disclosures), [Matchmaker Exchange](/handbook/matchmaker-exchange), [Variant table and actionability](/handbook/variant-table-and-actionability).

## References

1. Rambla J, Baudis M, Ariosa R, et al. Beacon v2 and Beacon networks: A "lingua franca" for federated data discovery in biomedical genomics, and beyond. *Human Mutation*. 2022;43(6):791-799. doi:10.1002/humu.24369 (PMID: 35297548).

## Implementation sources

- `backend/app/Http/Controllers/Beacon/BeaconController.php` (`BeaconController`)
- `backend/app/Services/Beacon/BeaconService.php` (`BeaconService`)
- `backend/app/Services/Beacon/BeaconFilters.php` (`BeaconFilters`)
- `backend/app/Services/Beacon/UnsupportedBeaconFilterException.php` (`UnsupportedBeaconFilterException`)
- `backend/app/Http/Middleware/RequireDiscoveryEnabled.php` (`RequireDiscoveryEnabled`)
- `backend/routes/api.php` (`/api/beacon/*` route group)
