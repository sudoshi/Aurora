---
id: matchmaker-exchange
title: Matchmaker Exchange
section: Rare disease
order: 530
route: /rare-disease
status: disconnected
summary: Implements GA4GH Matchmaker Exchange v1.0 inbound and outbound phenotype-plus-gene matching with explicit patient opt-in consent and disclosure logging.
---

## Purpose

Matchmaker Exchange (MME) connects rare-disease repositories under the Global Alliance for Genomics and Health (GA4GH) MME v1.0 protocol [1] so clinicians investigating an undiagnosed patient can discover similar cases at external peer nodes using de-identified Human Phenotype Ontology (HPO) features and candidate genes, followed by contact-mediated clinical review.

In the synthetic beta environment, MME is `disconnected`: `RequireDiscoveryEnabled` returns Hypertext Transfer Protocol (HTTP) status 404 on both inbound `/api/mme/v1/match` and outbound `/api/odysseys/{odyssey}/mme-search` whenever `beta.synthetic = true` or `services.mme.enabled !== true`.

## Using it

1. In a connected deployment with MME enabled, record explicit MME discovery opt-in consent for the patient (see [Discovery consent and disclosures](/handbook/discovery-consent-and-disclosures)).
2. Open the patient's diagnostic odyssey under `Rare disease`, confirm HPO phenotypes and candidate genomic variants are recorded, and locate `Similar cases elsewhere`.
3. Click `Search Matchmaker Exchange` to query configured peer nodes (disabled in synthetic beta because no external peer nodes are connected; displays an opt-in warning when patient consent is missing).
4. Review stored matches ordered by similarity score and use the contact link (`https://`, `http://`, or `mailto:`) to coordinate follow-up.

## Data

- **Wire format (`MmeProfileSerializer`):** `application/vnd.ga4gh.matchmaker.v1.0+json`. Emits pseudonymous `patient.id = "aurora-odyssey-<id>"`, `contact` (`config('services.mme.contact')`), `species = "NCBITaxon:9606"`, `features` (`id`, `label`, `observed = 'yes'|'no'`, optional `ageOfOnset`), and `genomicFeatures` (excluding `UNKNOWN` gene symbols; coordinates shifted to 0-based `start = position - 1` only when `genome_build` is known; `zygosity` mapped as `homozygous -> 2`, `heterozygous|hemizygous -> 1`). Free-text patient labels/titles are deliberately omitted.
- **Tables:** `app.mme_peers` (peer base URLs, tokens, direction flags), `app.mme_matches` (stored matches per `(odyssey_id, peer_id)` deduplicated by `matched_profile->id`, clamped score `[0, 1]`, sanitized `contact_href`), plus `DiscoveryConsent` and `DisclosureLog` tables.

## Method

### Inbound scoring (`MmeMatchService::match`)

Evaluated only over local odysseys that have at least one phenotype feature AND active `DiscoveryChannel::MME` patient consent (re-checked right after scoring so a mid-request consent withdrawal excludes that patient):

```text
Symbols:
  F_req   = unique HPO IDs in incoming patient.features where observed != "no"
  F_loc   = unique HPO IDs in local odyssey phenotypeFeatures where excluded = false
  G_req   = unique uppercase gene symbols in incoming genomicFeatures (excluding UNKNOWN)
  G_loc   = unique uppercase gene symbols in clinical.genomic_variants for local patient

Phenotype Jaccard similarity:
  pheno = |F_req intersect F_loc| / |F_req union F_loc|    (0.0 if union is empty)

Gene overlap indicator:
  gene_match = 1.0  if (G_req intersect G_loc) is non-empty
               0.0  otherwise

Combined patient score:
  score = round(0.6 * pheno + 0.4 * gene_match, 4)

Threshold and cap:
  Include iff score >= 0.05; sort descending by score; return at most 50 matches.
```

Before returning inbound results, `MmeMatchService::resultsEnvelope` records every disclosed odyssey in `DisclosureLog::returning` and drops any match whose disclosure failed to record.

### Outbound search (`MmeOutboundService::searchForOdyssey`)

1. Requires active `DiscoveryChannel::MME` consent (throws `DiscoveryOptInRequiredException` otherwise).
2. Iterates over `MmePeer::active()->outbound()`. Before *each* peer POST, calls `DisclosureLog::startSending` (re-checking consent in case it ended while waiting on an earlier peer).
3. Sends POST `{peer.base_url}/match` with `withoutRedirecting()` (preventing token/profile leakage on HTTP redirects), 20-second timeout, and `X-Auth-Token`.
4. Records final disclosure outcome (`delivered`, `refused`, or `unconfirmed`) in `finally`.
5. Sanitizes incoming `contact.href` to allow only `http://`, `https://`, or `mailto:` URLs (max 255 characters), neutralizing script schemes.

### Worked example

Evaluating `MmeMatchService`'s score formula on an incoming query with observed HPO terms `{HP:0001250, HP:0001263, HP:0000252}` against a local odyssey with `{HP:0001250, HP:0001263, HP:0001249}`:

```text
Shared HPO terms: {HP:0001250, HP:0001263}  (|intersection| = 2)
Union HPO terms:  4 distinct terms          (|union| = 4)
pheno = 2 / 4 = 0.5

Case A (shared candidate gene -> gene_match = 1.0):
  score = round(0.6 * 0.5 + 0.4 * 1.0, 4) = 0.7000  (>= 0.05 -> returned)

Case B (no shared gene -> gene_match = 0.0):
  score = round(0.6 * 0.5 + 0.4 * 0.0, 4) = 0.3000  (>= 0.05 -> returned)
```

## Interpretation

Inbound phenotype matching uses flat set-based Jaccard overlap on exact HPO identifiers without ontology hierarchy (parent/child) expansion or information-content weighting. Two clinically related terms (such as a specific seizure subtype and general `HP:0001250` Seizures) score `0` overlap unless both nodes record the identical HPO identifier.

## Limits

- **Disconnected in synthetic beta.** `RequireDiscoveryEnabled` returns HTTP 404 for both inbound `/api/mme/v1/match` and outbound `/api/odysseys/{odyssey}/mme-search` when `beta.synthetic = true` or `services.mme.enabled !== true`.
- Exact HPO identifier Jaccard matching does not traverse the HPO directed acyclic graph or weight rare phenotypes above common ones.
- Gene matching is binary (`1.0` for any shared gene symbol, `0.0` otherwise) and does not compare exact variant coordinates, pathogenicity, or inheritance mode.
- Inbound matching returns at most 50 candidates (`array_slice($results, 0, 50)`) scoring `>= 0.05`.

## Access and audit

- **Inbound `POST /api/mme/v1/match`:** public route gated by `RequireDiscoveryEnabled:mme` and peer token middleware (`mme.peer` / `AuthenticateMmePeer`); every returned patient match is logged fail-closed via `DisclosureLog::returning`.
- **Outbound `POST /api/odysseys/{odyssey}/mme-search`:** requires `auth:sanctum`, `RequireAssignedAccount`, `throttle:api`, `audit.phi:odyssey` (`phi.write`), `RequireDiscoveryEnabled:mme`, active patient MME consent, and `DisclosureLog::startSending` / `outcome`.
- **Match listing `GET /api/odysseys/{odyssey}/mme-matches`:** requires `auth:sanctum`, `RequireAssignedAccount`, `throttle:api`, and `audit.phi:odyssey` (`phi.access`).

Related capabilities: [Discovery consent and disclosures](/handbook/discovery-consent-and-disclosures), [Diagnostic odyssey](/handbook/diagnostic-odyssey), [Phenotype capture (HPO)](/handbook/phenotype-capture-hpo), [Beacon v2](/handbook/beacon-v2).

## References

1. Philippakis AA, et al. The Matchmaker Exchange: A Platform for Rare Disease Gene Discovery. *Human Mutation*. 2015. doi:10.1002/humu.22858 (PMID: 26295439).

## Implementation sources

- `backend/app/Services/Matchmaker/MmeMatchService.php` (`resultsEnvelope`, `matchAgainstLocal`, `match`)
- `backend/app/Services/Matchmaker/MmeOutboundService.php` (`searchForOdyssey`, `score`, `contactHref`)
- `backend/app/Services/Matchmaker/MmeProfileSerializer.php` (`serialize`)
- `backend/app/Http/Controllers/Mme/MatchController.php` (`match`)
- `backend/app/Http/Controllers/Mme/MmeSearchController.php` (`search`, `list`)
- `backend/app/Http/Middleware/RequireDiscoveryEnabled.php`
- `backend/app/Http/Middleware/AuthenticateMmePeer.php`
- `backend/routes/api.php` (MME inbound and outbound routes)
- `frontend/src/features/matchmaker/components/MmeMatchesPanel.tsx` (`MmeMatchesPanel`, `formatMmeSearchError`)
- `frontend/src/features/matchmaker/api/matchmakerApi.ts`
- `frontend/src/features/matchmaker/hooks/useMatchmaker.ts`
