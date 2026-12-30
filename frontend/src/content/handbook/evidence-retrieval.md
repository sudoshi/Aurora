---
id: evidence-retrieval
title: Evidence retrieval
section: Assistance
order: 740
status: disconnected
summary: Queries PubMed, ClinicalTrials.gov, and ClinVar via an ephemeral local BioMCP stdio process and normalizes verified source identifiers and canonical URLs.
---

## Purpose

Evidence retrieval (`ai/app/services/biomcp_service.py`) fetches live biomedical citations from PubMed, ClinicalTrials.gov [1], and ClinVar [2] to ground [Decision drafting](/handbook/decision-drafting) in real external records rather than language-model memory. It runs only when `settings.biomcp_enabled = true` and is `disconnected` in the isolated synthetic beta environment.

## Data

### Inputs to `BioMcpService::gather`

| Parameter | Sanitization and cap |
|---|---|
| `genes` | Deduplicated, restricted to `^[A-Z][A-Z0-9-]{1,14}$`, capped at `2` genes. |
| `conditions` | Deduplicated, restricted to `^[\w ,()/.'-]{1,120}$`, capped at `5` conditions. |
| `drugs` | Accepted in method signature; not currently included in BioMCP search arguments. |
| `max_per_source` | Default `5`, clamped to `1`..`20`. |

### Normalized output schema

Returns `{"articles": [...], "trials": [...], "variants": [...]}` where every item has exactly four strings (`type`, `id`, `title` truncated to 500 characters, `url`) constructed strictly from validated identifiers:

| Entity | Identifier regex | Canonical URL constructed by Aurora |
|---|---|---|
| `article` | `[0-9]{1,12}` -> `PMID:<pmid>` | `https://pubmed.ncbi.nlm.nih.gov/<pmid>/` |
| `trial` | `NCT[0-9]{8}` | `https://clinicaltrials.gov/study/<nct_id>` |
| `variant` | `VCV[0-9]{9,12}(\.[0-9]+)?` or `[0-9]{1,12}` | `https://www.ncbi.nlm.nih.gov/clinvar/<id>/` (or `variation/<id>/` for numeric IDs) |

## Method

1. If `settings.biomcp_enabled` is false, `max_per_source < 1`, or both sanitized `genes` and `conditions` are empty, returns empty lists immediately without spawning a subprocess.
2. Opens an ephemeral `evidence_session()` inside a fresh temporary directory (`HOME` and `XDG_CACHE_HOME` pointed at the temp directory, `stderr` sent to `/dev/null`), spawning `biomcp-cli serve` over stdio (no listening port, no CLI query arguments, no persistent cache).
3. Issues parallel MCP `call_tool` searches (per-query timeout `20.0` seconds, overall session timeout `25.0` seconds):
   - One PubMed `article` query using the first gene and/or first condition.
   - One ClinicalTrials.gov `trial` query using up to 5 conditions (when conditions are non-empty).
   - One pathogenic ClinVar `variant` query per gene (up to 2 genes).
4. Verifies each reply's schema prefix (`biomcp.<entity>-page/`) and status (`complete` or `partial`), discards any record failing strict ID regex validation, constructs canonical URLs without trusting upstream links, deduplicates by `id`, and records Prometheus histogram observations (`evidence.labels(source, outcome)`).
5. On any upstream error or timeout, logs only the entity name and exception class (never clinical query terms or error bodies) and returns an empty list for that source.

## Interpretation

An empty `articles`, `trials`, or `variants` array means either BioMCP is disabled, the query returned no matches, or the upstream source timed out within 20 seconds; it does not mean no published literature or trials exist.

## Limits

- **Disconnected in synthetic beta.** Requires `biomcp_enabled = true`, an installed `biomcp-cli` binary, and outbound internet access to NCBI/ClinicalTrials.gov.
- Only the first gene and first condition are passed to the PubMed article search; `drugs` is accepted by `gather()` but unused in query construction.
- No standalone HTTP endpoint exposes `BioMcpService::gather` directly; it is invoked internally by `ai/app/routers/decisions.py::draft_decision`, and trial retrieval returns structured registry metadata without verifying full ClinicalTrials.gov protocol eligibility criteria [1] or ClinVar review star ratings [2].

## Access and audit

Accessed indirectly via `POST /api/cases/{case}/decisions/draft` (`CasePolicy::view`, `audit.phi:decisions`) or `POST /api/ai/abby/draft-decision` (`throttle:30,1`, `audit.phi:ai`). Query terms are never logged on failure, and temporary stdio caches are deleted when each session exits.

Related capabilities: [Decision drafting](/handbook/decision-drafting), [ClinVar reference](/handbook/clinvar-reference), [Copilot guidelines, trials, and interactions](/handbook/copilot-guidelines-trials-interactions).

## References

1. Zarin DA, Tse T, Williams RJ, Califf RM, Ide NC. The ClinicalTrials.gov results database: update and key issues. *New England Journal of Medicine*. 2011;364(9):852-860. doi:10.1056/NEJMsa1012065 (PMID: 21366476).
2. Landrum MJ, et al. ClinVar: improvements to accessing data. *Nucleic Acids Research*. 2020;48(D1):D835-D844. doi:10.1093/nar/gkz972 (PMID: 31777943).

## Implementation sources

- `ai/app/services/biomcp_service.py` (`_TIMEOUT_S`, `evidence_session`, `_search`, `_normalize`, `BioMcpService::gather`)
- `ai/app/routers/decisions.py` (`draft_decision`)
