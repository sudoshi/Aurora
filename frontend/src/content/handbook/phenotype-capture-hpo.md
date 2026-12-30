---
id: phenotype-capture-hpo
title: Phenotype capture (HPO)
section: Rare disease
order: 510
route: /rare-disease
status: limited
summary: Searches Human Phenotype Ontology terms (147 offline terms in synthetic beta or live JAX API when connected) and records observed or excluded features.
---

## Purpose

Phenotype capture records structured clinical signs and symptoms for a patient's diagnostic odyssey using standardized Human Phenotype Ontology (HPO) identifiers (`HP:NNNNNNN`) [1], distinguishing observed features from explicitly excluded features and supporting optional onset, severity, and frequency HPO modifiers.

In the synthetic beta environment, HPO search is `limited` to a bundled offline subset of 147 terms (`hp/releases/2026-12-09`) with zero external network calls.

## Using it

1. Open a diagnostic odyssey under `Rare disease` and locate the `Phenotype` panel.
2. Search by finding name, synonym, or `HP:` code (in synthetic beta, search uses the 147-term offline example set and shows matching synonyms below the official name).
3. Select a term, optionally tick `Looked for and not present` for an excluded finding (or select `Severity`, `Onset`, `Frequency`, and `Evidence (optional)` for an observed finding), and click `Add phenotype`.
4. Review recorded phenotypes (excluded terms display an `Absent` badge) and remove a mistakenly recorded feature if you recorded it or hold an administrator role.

## Data

### Stored phenotype features (`app.phenotype_features`)

- `odyssey_id`: parent diagnostic odyssey.
- `hpo_id`, `hpo_label`: standardized `HP:NNNNNNN` identifier and display label.
- `excluded`: boolean (`false` = observed, `true` = explicitly absent/excluded).
- `onset_hpo_id`, `severity_hpo_id`, `frequency_hpo_id`: optional HPO modifier codes.
- `evidence`: optional supporting reference text.
- `recorded_by`: authenticated user identifier.

### Search endpoint (`GET /api/hpo/search`)

Accepts `q` (required string, 1 to 100 characters) and optional `limit` (integer `1`..`25`, default `10`). Returns `{id, label, definition, synonyms}` objects.

## Method

### Synthetic beta offline ranking (`HpoExampleTerms::search`)

When `beta.synthetic = true`, `HpoService::search` queries `backend/resources/data/hpo-example-terms.json` (`147` terms from HPO release `hp/releases/2026-12-09`) and never makes outbound network requests. Matches are ranked by lowest integer score, then alphabetically by `label`:

```text
Symbols:
  q = lowercase(trim(query))

Match rank (lower is closer; null = excluded):
  0  if q = lower(label) or q = lower(id)             (exact label or HPO ID)
  1  else if q equals any lower(synonym) exactly       (exact synonym)
  2  else if lower(label) starts with q                (label prefix)
  3  else if lower(label) or lower(id) contains q      (label or ID substring)
  4  else if any lower(synonym) contains q             (synonym substring)
  null otherwise
```

### Connected HPO search (`HpoService::fetch`)

When `beta.synthetic = false`, `HpoService::search` calls `GET https://ontology.jax.org/api/hp/search` (10-second timeout), validates that each returned term has an `id` matching `^HP:\d{7}$` and a non-empty `name`, and caches successful results for 24 hours (`hpo:search:v2:<md5>`). On network or upstream failure, it logs a warning without logging the patient-describing query string and returns Hypertext Transfer Protocol (HTTP) status 503 (`"HPO search is unavailable. Try again later."`) rather than caching an empty list.

## Interpretation

An empty search result in synthetic beta means no term among the 147 bundled HPO examples matched the query, not that the phenotype does not exist in the full HPO vocabulary. Explicitly recording `excluded = true` distinguishes a ruled-out clinical sign from an unassessed sign during [Phenopacket exchange](/handbook/phenopacket-exchange) and [Matchmaker Exchange](/handbook/matchmaker-exchange).

## Limits

- **147-term offline catalog in synthetic beta.** Full HPO autocomplete against `ontology.jax.org` is disabled when `beta.synthetic = true`.
- `GET /api/hpo/search` is rate-limited to `60` requests per minute (`throttle:60,1`) and does not run `audit.phi` because terminology queries carry no patient identifier (and error logs suppress the query text).

## Access and audit

- `GET /api/odysseys/{odyssey}/phenotypes` (`phi.access`), `POST /api/odysseys/{odyssey}/phenotypes` (`phi.write`), and `DELETE /api/phenotypes/{phenotype}` (`phi.write`) require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300/min), and `audit.phi:odyssey`.
- `GET /api/hpo/search` requires `auth:sanctum`, `RequireAssignedAccount`, and `throttle:60,1` (60/min).

This service uses the Human Phenotype Ontology (release 2026-12-09). More information is available at http://www.human-phenotype-ontology.org.

Related capabilities: [Diagnostic odyssey](/handbook/diagnostic-odyssey), [Phenopacket exchange](/handbook/phenopacket-exchange), [Matchmaker Exchange](/handbook/matchmaker-exchange).

## References

1. Gargano MA, Matentzoglu N, Coleman B, et al. The Human Phenotype Ontology in 2024: phenotypes around the world. *Nucleic Acids Research*. 2024. doi:10.1093/nar/gkad1005 (PMID: 37953324).

## Implementation sources

- `backend/app/Services/RareDisease/HpoService.php` (`BASE`, `search`, `fetch`, `unavailable`)
- `backend/app/Services/RareDisease/HpoExampleTerms.php` (`version`, `search`, `rank`, `catalog`)
- `backend/resources/data/hpo-example-terms.json`
- `backend/app/Http/Controllers/HpoTermController.php` (`search`)
- `backend/app/Http/Controllers/PhenotypeFeatureController.php` (`index`, `store`, `destroy`)
- `backend/routes/api.php` (Odyssey and HPO search routes)
- `frontend/src/features/rare-disease/components/PhenotypeCapturePanel.tsx` (`PhenotypeCapturePanel`, `NewPhenotype`)
- `frontend/src/features/rare-disease/components/HpoAutocomplete.tsx` (`HpoAutocomplete`)
- `frontend/src/features/rare-disease/types/index.ts` (`HPO_SEVERITY`, `HPO_ONSET`, `HPO_FREQUENCY`)
