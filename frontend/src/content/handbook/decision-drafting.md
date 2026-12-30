---
id: decision-drafting
title: Decision drafting
section: Assistance
order: 710
route: /cases
status: limited
summary: Stages de-identified, BioMCP-grounded AI decision drafts for clinician review with 30-minute encrypted TTL, source selection, and edit-distance metrics.
---

## Purpose

Decision drafting generates a structured advisory decision draft for a clinical case by combining a de-identified clinical snapshot with real PubMed, ClinicalTrials.gov, and ClinVar citations from [Evidence retrieval](/handbook/evidence-retrieval), staging the draft under an encrypted 30-minute review lock, and recording objective review metrics (review time, edit distance, source retention, and confidence delta) when a clinician formally proposes the decision, implementing clinician-in-the-loop transparency and alert-fatigue safeguards highlighted in clinical decision support reviews [1].

In a synthetic beta without a connected model, decision drafting is off: `AiDecisionController::draft`, `AiProxyController::proxy`, and `DecisionController::store` block all AI drafting and AI-draft provenance fields with Hypertext Transfer Protocol (HTTP) status 403 when `beta.synthetic = true` and `beta.ai_connected` is false. The hosted beta has Google Gemini connected, so drafting is available there.

## Using it

1. When a language model is connected (in a connected deployment or on the hosted synthetic beta), open an accessible case and request an AI decision draft.
2. Wait for the server to gather de-identified patient facts and external evidence and stage a 30-minute review draft.
3. Inspect the drafted decision type, recommendation, rationale, model confidence, and numbered evidence sources.
4. Edit the recommendation or rationale as needed, select which retrieved sources you accept, confirm that you reviewed the evidence, and optionally enter your own confidence score.
5. Submit the reviewed decision before the 30-minute draft expires to record it as a `proposed` decision on the case.

## Data

- **Staged draft (`POST /api/cases/{case}/decisions/draft`):** calls FastAPI `POST /api/ai/abby/draft-decision` (`ai/app/routers/decisions.py`), then calls `DecisionReviewService::stage` to store an encrypted JSON snapshot (`at`, `patient_id`, `draft`) in Laravel cache under key `decision-draft:{user_id}:{case_id}:{draft_uuid}` for `30` minutes (`MINUTES = 30`).
- **De-identified snapshot sent to the model (`_deidentified_context`):** transmits only computed integer age, `sex`, distinct gene symbols, up to 15 conditions, up to 15 active medications, up to 15 recent measurements, up to 15 observations, the clinical question, and retrieved BioMCP evidence IDs/titles. Patient name, MRN, date of birth, and identifiers are never included.
- **Recorded decision (`POST /api/cases/{case}/decisions`):** requires `ai_generated = true`, `draft_id` (UUID), and `ai_review` (`evidence_reviewed = true`, `accepted_source_indices` distinct integer indices up to 60, optional `reviewer_confidence` in `[0, 1]`). Persists `ai_generated`, `ai_model`, `ai_confidence`, `ai_drafted_at`, `ai_sources` (accepted items only), and `ai_review_metrics` on `app.decisions`.

## Method

### Staging, source grounding, and review-metric computation (`DecisionReviewService`)

1. **Citation integrity (`ai/app/routers/decisions.py`):** `sources` is populated directly from `BioMcpService::gather` output (never from model-generated text), preventing fabricated citations.
2. **Atomic one-time recording (`DecisionReviewService::record`):** acquires a 20-second `Cache::lock` on `{key}:review`, verifies the encrypted snapshot exists, belongs to `(user_id, case_id, patient_id)`, and satisfies `0 <= elapsed < 1,800` seconds, checks that every index in `accepted_source_indices` refers to a real source in the staged draft, creates the `Decision`, and deletes the cache key so a draft cannot be replayed.
3. **Computed `ai_review_metrics`:**

```text
review_seconds            = now - staged_at
recommendation_edit_bytes = levenshtein(draft.recommendation, final.recommendation)
                            (null if max byte length > 8,192)
rationale_edit_bytes      = levenshtein(draft.rationale ?? "", final.rationale ?? "")
                            (null if max byte length > 8,192)
type_changed              = (draft.decision_type != final.decision_type)
sources_kept              = count(accepted_source_indices)
sources_rejected          = count(draft.sources) - sources_kept
reviewer_confidence       = float(ai_review.reviewer_confidence) or null
confidence_delta          = round(reviewer_confidence - draft.confidence, 3) or null
```

## Interpretation

`recommendation_edit_bytes` and `rationale_edit_bytes` use PHP's byte-level `levenshtein()` distance (capped at 8,192 bytes per string to bound quadratic runtime) as a measure of clinician modification, not semantic equivalence. A recorded draft still starts in `status = proposed` and requires team voting and clinician finalization under [Decisions and voting](/handbook/decisions-and-voting).

## Limits

- **Off in a synthetic beta with no connected model.** All three entry points (`POST /api/cases/{case}/decisions/draft`, `POST /api/ai/abby/draft-decision`, and AI fields on `POST /api/cases/{case}/decisions`) return HTTP 403 when `beta.synthetic = true` and `beta.ai_connected` is false.
- **No outside evidence when BioMCP is off (including the hosted beta).** When `biomcp_enabled = false`, drafts still run with an empty `sources` list and any guideline the model names from memory is dropped; the form notes that no external evidence was retrieved.
- Requires `GEMINI_API_KEY` or `CLAUDE_API_KEY` in the AI service; if neither is configured, `draft_decision` returns HTTP 502.
- Drafts expire permanently after 30 minutes (`1,800` seconds) and are bound to the requesting user and case; unlike clinically validated decision support interventions [1], Aurora's drafting prompt has no prospective clinical validation study in the repository.

## Access and audit

- `POST /api/cases/{case}/decisions/draft` requires `auth:sanctum`, `RequireAssignedAccount`, `throttle:api`, `CasePolicy::view`, `audit.phi:decisions` (`phi.write`), and `AiServiceClient::modelConnected()` (either `beta.synthetic = false` or `beta.ai_connected = true`).
- `POST /api/cases/{case}/decisions` requires `CasePolicy::view` and `audit.phi:decisions` (`phi.write`).

Related capabilities: [Decisions and voting](/handbook/decisions-and-voting), [Evidence retrieval](/handbook/evidence-retrieval), [Abby assistant](/handbook/abby-assistant).

## References

1. Sutton RT, Pincock D, Baumgart DC, Sadowski DC, Fedorak RN, Kroeker KI. An overview of clinical decision support systems: benefits, risks, and strategies for success. *npj Digital Medicine*. 2020;3:17. doi:10.1038/s41746-020-0221-y (PMID: 32047862).

## Implementation sources

- `backend/app/Http/Controllers/AiDecisionController.php` (`draft`)
- `backend/app/Services/AiServiceClient.php` (`modelConnected`)
- `backend/app/Services/DecisionReviewService.php` (`MINUTES`, `stage`, `record`, `distance`)
- `backend/app/Http/Controllers/DecisionController.php` (`store`)
- `backend/app/Http/Controllers/AiProxyController.php` (`proxy`)
- `ai/app/routers/decisions.py` (`draft_decision`, `_fetch_clinical_context`, `_deidentified_context`, `_extract_json`)
- `backend/routes/api.php` (Decisions and AI proxy route groups)
