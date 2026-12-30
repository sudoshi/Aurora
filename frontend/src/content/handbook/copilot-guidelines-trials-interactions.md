---
id: copilot-guidelines-trials-interactions
title: Copilot guidelines, trials, and interactions
section: Assistance
order: 720
route: /copilot
status: limited
summary: Provides LLM-based guideline concordance, trial suggestions, drug-drug interaction checks, case summaries, and algorithmic ECOG and Charlson scores.
---

## Purpose

Clinical Copilot aggregates six interactive tools (trial matching, guideline concordance checking, drug-drug interaction checking, genomic variant interpretation, prognostic scoring, and rare-disease diagnosis suggestions) alongside clinical document summarization into a single workspace to support multidisciplinary case preparation.

Only Eastern Cooperative Oncology Group (ECOG) performance status and the Charlson Comorbidity Index (CCI) [1] are computed algorithmically; guideline concordance, trial suggestions, drug interactions, risk stratification, and summaries rely on a language model: Google Gemini in the hosted beta, or local Ollama on other installations. Where this page says Ollama, the same code path uses Gemini when it is connected.

## Using it

1. Open `Copilot` (`Abby Copilot`) from the `Evidence` group in the left sidebar.
2. Search for a patient by name, MRN, or ID and click `Load Patient`; both the selected patient and active tool are kept in the URL (`?patient=<id>&tab=<tool>`).
3. Switch across the six tool tabs (`Trial Matching`, `Guidelines`, `Drug Interactions`, `Genomics`, `Prognosis`, and `Rare Disease`); each tool runs only when you start it.
4. Run `Trial Matching`, `Guidelines`, `Drug Interactions`, `Genomics`, `Prognosis`, or `Rare Disease` with the loaded patient's conditions, medications, and optional inputs (for rare-disease suggestions, enter findings under `Findings, one per line` and click `Suggest diagnoses`; see [Phenotype-driven gene ranking](/handbook/phenotype-driven-gene-ranking)).
5. Verify every model-generated recommendation, guideline version, trial criterion, interaction severity, and risk score against primary clinical references.

## Data

All endpoints are proxied through Laravel `/api/ai/*` to FastAPI (`ai/app/routers/decision_support.py` and `ai/app/routers/copilot.py`):

| Endpoint | Backing service | Deterministic or LLM |
|---|---|---|
| `POST /api/ai/decision-support/guidelines` | `guideline_checker.py::check_concordance` | Ollama LLM JSON (`concordant`, `guideline_referenced`, `supporting_evidence`, `concerns`, `alternative_recommendations`, `confidence`) |
| `POST /api/ai/decision-support/trials` | `trial_matching.py::match_trials` | Ollama LLM JSON (up to 5 `TrialSuggestion` items) |
| `POST /api/ai/decision-support/drug-interactions` | `drug_interaction_checker.py::check_interactions` | Ollama LLM JSON (`major`/`moderate`/`minor` interactions) |
| `POST /api/ai/decision-support/prognosis` | `prognostic_scorer.py::calculate_scores` | Algorithmic ECOG + algorithmic CCI + optional Ollama risk stratification (`0`..`10`) |
| `POST /api/ai/decision-support/rare-disease` | `rare_disease_matcher.py::match_phenotype` | Ollama LLM JSON (up to 5 candidate rare diseases) |
| `POST /api/ai/copilot/summarize`, `/case-brief`, `/session-note` | `ai/app/routers/copilot.py` | Ollama LLM (`temperature = 0.2`, 3 attempts: 180s/60s/60s timeout) |

## Method

### Algorithmic ECOG and Charlson Comorbidity Index (`ai/app/services/prognostic_scorer.py`)

```text
ECOG Performance Status (clamped to integer 0..5):
  0..1 -> low_risk
  2    -> intermediate
  3..5 -> high_risk

Charlson Comorbidity Index (19 condition categories, whole-word regex \b<term>s?\b on lowercased strings):
  Weight 1: mi, chf, pvd, cva, dementia, copd, connective_tissue, ulcer,
            mild_liver, diabetes_uncomplicated
  Weight 2: diabetes_complicated, hemiplegia, renal, malignancy,
            leukemia, lymphoma
  Weight 3: moderate_severe_liver
  Weight 6: metastatic, aids

  Paired-category mutual exclusivity (_CCI_SUPERSEDES):
    diabetes_complicated  supersedes  diabetes_uncomplicated
    moderate_severe_liver supersedes  mild_liver
    metastatic            supersedes  malignancy

  "hearing aid", "walking aid", "mobility aid" and "visual aid" are removed before
  matching, so equipment does not score as AIDS.

  Age adjustment (when age >= 50):
    age_points = floor((age - 40) / 10)   (50-59 -> +1, 60-69 -> +2, 70-79 -> +3, ...)

  Total CCI = sum(non-superseded matched category weights) + age_points
  Risk category:
    0..2 -> low_risk
    3..4 -> intermediate
    >= 5 -> high_risk
```

### LLM-backed Copilot tools

`check_concordance`, `match_trials`, `check_interactions`, and `_llm_risk_stratification` format inputs into structured JSON prompts sent to Ollama via `call_ollama_json`. When Ollama is unavailable, `decision_support.py` catches the error and returns `ai_status = 'degraded'` with empty lists (or partial algorithmic scores for prognosis).

### Worked example

Executed against `prognostic_scorer.py::calculate_ecog` and `calculate_charlson` via `ai/.venv/bin/python`:

```text
ECOG = 2:
  value = 2.0, category = "intermediate"

CCI for ["Diabetic nephropathy", "Type 2 diabetes mellitus",
         "Metastatic lung cancer", "Non-small cell lung cancer",
         "Chronic kidney disease stage 3", "Chronic lymphocytic leukemia"], age = 65:
  diabetes_complicated (+2; supersedes diabetes_uncomplicated)
  + renal (+2)
  + leukemia (+2; NOT superseded by metastatic)
  + metastatic (+6; supersedes malignancy)
  + age_adjustment floor((65 - 40) / 10) = +2
  Total CCI = 14.0, category = "high_risk"

Whole-word and equipment guards for ["Iron deficiency anemia",
                                     "Obstructive sleep apnea",
                                     "Uses bilateral hearing aids"], age = 45:
  Neither "mi" (inside "anemia") nor "sle" (inside "sleep") matches,
  and "hearing aids" is stripped before matching "aids" -> Total CCI = 0.0, category = "low_risk"
```

## Interpretation

- Guideline concordance, trial suggestions, and drug-interaction outputs are generated purely from LLM parametric memory without live access to NCCN/ASCO guidelines, ClinicalTrials.gov eligibility databases, or a curated pharmacology database (such as DrugBank or Lexicomp).
- Even for `prognosis`, the third card (`Risk Stratification Assessment`) is LLM-generated whereas `ECOG Performance Status` and `Charlson Comorbidity Index` are algorithmic.

## Limits

- **Fixed English phrase vocabulary and no negation handling in CCI.** `_names_condition` matches a fixed set of English phrases using whole-word boundaries (`\b<term>s?\b`). Valid clinical phrasing outside the phrase sets (for example `"Type 2 diabetes with neuropathy"` when only `"diabetes with complications"`, `"diabetic nephropathy"`, and `"diabetic retinopathy"` are listed for `diabetes_complicated`) falls back to `diabetes_uncomplicated`, and negated strings such as `"no history of myocardial infarction"` still match `"myocardial infarction"` and add `+1`.
- **LLM-only drug interactions and trial matching.** Outputs can omit major interactions, fabricate guideline version numbers, or suggest non-existent trials; when Ollama is offline, these tools return `ai_status = 'degraded'`.
- `AiProxyController::proxy` requires `CasePolicy::view` on `case_id` for `copilot/case-brief` and (when `case_id` is supplied) `copilot/summarize`, but does not enforce case authorization on `copilot/session-note` or `decision-support/*`.

## Access and audit

All endpoints run through `POST /api/ai/*`, requiring `auth:sanctum`, `RequireAssignedAccount`, `throttle:30,1` (30 requests per minute), and `audit.phi:ai` (`LogPhiAccess`, `phi.write`). `copilot/case-brief` and case-linked `copilot/summarize` additionally authorize `CasePolicy::view`.

Related capabilities: [Abby assistant](/handbook/abby-assistant), [Decision drafting](/handbook/decision-drafting), [Phenotype-driven gene ranking](/handbook/phenotype-driven-gene-ranking), [Evidence retrieval](/handbook/evidence-retrieval).

## References

1. Charlson ME, Pompei P, Ales KL, MacKenzie CR. A new method of classifying prognostic comorbidity in longitudinal studies: development and validation. *Journal of Chronic Diseases*. 1987;40(5):373-383. doi:10.1016/0021-9681(87)90171-8 (PMID: 3558716).

## Implementation sources

- `ai/app/services/prognostic_scorer.py` (`_CCI_WEIGHTS`, `_CCI_SUPERSEDES`, `_names_condition`, `calculate_ecog`, `calculate_charlson`, `_llm_risk_stratification`, `calculate_scores`)
- `ai/app/services/guideline_checker.py` (`check_concordance`)
- `ai/app/services/trial_matching.py` (`match_trials`)
- `ai/app/services/drug_interaction_checker.py` (`check_interactions`)
- `ai/app/services/rare_disease_matcher.py` (`match_phenotype`)
- `ai/app/routers/decision_support.py`
- `ai/app/routers/copilot.py`
- `backend/app/Http/Controllers/AiProxyController.php` (`proxy`)
- `backend/routes/api.php` (AI proxy route group)
- `frontend/src/features/copilot/pages/CopilotPage.tsx` (`CopilotPage`)
- `frontend/src/features/copilot/components/TrialMatchResults.tsx`
- `frontend/src/features/copilot/components/GuidelineConcordance.tsx`
- `frontend/src/features/copilot/components/DrugInteractionPanel.tsx`
- `frontend/src/features/copilot/components/VariantPanel.tsx`
- `frontend/src/features/copilot/components/PrognosisPanel.tsx`
- `frontend/src/features/copilot/components/RareDiseasePanel.tsx` (`RareDiseasePanel`)
