---
id: phenotype-driven-gene-ranking
title: Phenotype-driven gene ranking
section: Rare disease
order: 540
route: /copilot
status: limited
summary: Uses a local language model to suggest up to five candidate rare diseases, matching features, workup steps, and genes to test from symptom lists.
---

## Purpose

Phenotype-driven rare-disease matching assists clinicians in brainstorming candidate diagnoses and genes to test from a list of observed Human Phenotype Ontology (HPO) symptoms [1] and optional patient context. In Aurora's current codebase, this capability is implemented exclusively as a prompt-based language model endpoint (`ai/app/services/rare_disease_matcher.py`); it departs from deterministic HPO-graph and variant-prioritization algorithms such as Exomiser [2] by performing no ontology semantic-similarity scoring, no inheritance-model filtering, and no patient-variant intersection.

## Using it

1. Open `Copilot` (`Abby Copilot`) from the `Evidence` group in the left sidebar, search for a patient by name, MRN, or ID, and click `Load Patient`.
2. Select the `Rare Disease` tab.
3. Enter observed clinical findings under `Findings, one per line` and click `Suggest diagnoses`.
4. Review each suggested candidate's confidence badge, Online Mendelian Inheritance in Man (OMIM) identifier (labeled `check this number`), `Findings that fit`, `What would tell it apart`, `Suggested workup`, and `Genetic testing`, verifying every identifier and gene-disease link against primary references.
5. Track formal rare-disease workups, HPO phenotypes, and external peer matching through `Rare disease` (see [Diagnostic odyssey](/handbook/diagnostic-odyssey) and [Phenotype capture (HPO)](/handbook/phenotype-capture-hpo)).

## Data

`POST /api/ai/decision-support/rare-disease` (proxied to FastAPI `ai/app/routers/decision_support.py::rare_disease_endpoint`):

| Direction | Fields |
|---|---|
| Request (`RareDiseaseMatchRequest`) | `symptoms` (list of symptom strings), optional `patient_context` (key-value dictionary such as age, sex, family history). |
| Response (`RareDiseaseMatchResponse`) | `matches[]` (each containing `disease_name`, optional `omim_id`, `confidence` normalized to `high`/`medium`/`low`, `matching_features[]`, `distinguishing_features[]`, `recommended_workup[]`, `genetic_testing[]`), optional `error`, and `ai_status` (`ok` or `degraded`). |

## Method

`ai/app/services/rare_disease_matcher.py::match_phenotype` joins `symptoms` with commas, appends optional `patient_context` key-value lines, and calls Ollama via `call_ollama_json` requesting up to 5 JSON matches. Post-processing coerces unrecognized `confidence` values to `'low'`, converts placeholder `omim_id` strings (`"null"`, `"none"`, `"unknown"`, `""`) to `null`, and drops malformed items with a warning log. If Ollama fails or is unreachable, `rare_disease_endpoint` catches the exception and returns `matches = []` with `ai_status = 'degraded'`.

There is no deterministic numeric scoring formula, no integration with the patient's `clinical.genomic_variants` VCF/MAF calls, and no HPO ontology graph computation.

## Interpretation

All ranked diagnoses, qualitative `confidence` tags, `omim_id` strings, and `genetic_testing` gene lists are unverified generative language-model outputs. OMIM numbers and gene-phenotype associations can be hallucinated or outdated and must be verified independently against OMIM, Orphanet, ClinGen, and peer-reviewed literature before ordering testing.

## Limits

- **No deterministic gene-prioritization engine.** Aurora does not run Exomiser, Phenomizer, LIRICAL, or variant-plus-phenotype Bayesian gene ranking; the `prioritization` stage in [Diagnostic odyssey](/handbook/diagnostic-odyssey) is a workflow state only.
- **Unvalidated LLM outputs.** Rankings depend entirely on the configured Ollama model and are not deterministic across model versions or temperatures.
- **No variant filtering.** Candidate genes are not cross-checked against the patient's sequenced variants, allele frequencies, or zygosity in `clinical.genomic_variants`.
- **Requires active Ollama inference.** When the local Ollama service is offline or unconfigured, the endpoint returns an empty list with `ai_status = 'degraded'`, and the `Rare Disease` tab displays a `Rare disease matching degraded` notice stating that an empty result does not rule anything out.

## Access and audit

`POST /api/ai/decision-support/rare-disease` runs through `AiProxyController::proxy`, requiring `auth:sanctum`, `RequireAssignedAccount`, `throttle:30,1` (30 requests per minute), and `audit.phi:ai` (`LogPhiAccess`, `phi.write`).

Related capabilities: [Diagnostic odyssey](/handbook/diagnostic-odyssey), [Phenotype capture (HPO)](/handbook/phenotype-capture-hpo), [Copilot guidelines, trials, and interactions](/handbook/copilot-guidelines-trials-interactions).

## References

1. Gargano MA, Matentzoglu N, Coleman B, et al. The Human Phenotype Ontology in 2024: phenotypes around the world. *Nucleic Acids Research*. 2024. doi:10.1093/nar/gkad1005 (PMID: 37953324).
2. Smedley D, Jacobsen JO, Jäger M, Köhler S, Robinson PN, et al. Next-generation diagnostics and disease-gene discovery with the Exomiser. *Nature Protocols*. 2015. doi:10.1038/nprot.2015.124 (PMID: 26562621).

## Implementation sources

- `ai/app/services/rare_disease_matcher.py` (`SYSTEM_PROMPT`, `match_phenotype`)
- `ai/app/routers/decision_support.py` (`rare_disease_endpoint`)
- `backend/app/Http/Controllers/AiProxyController.php` (`proxy`)
- `backend/routes/api.php` (AI proxy route group)
- `frontend/src/features/copilot/pages/CopilotPage.tsx` (`CopilotPage`)
- `frontend/src/features/copilot/components/RareDiseasePanel.tsx` (`RareDiseasePanel`)
