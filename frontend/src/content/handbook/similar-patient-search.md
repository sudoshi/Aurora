---
id: similar-patient-search
title: Similar patient search
section: Similarity and outcomes
order: 610
route: /similarity
status: available
summary: Ranks similar patients by weighted multi-dimensional pgvector cosine similarity over fingerprints or by embedding retrieval with five-domain Jaccard re-ranking.
---

## Purpose

Similar patient search helps clinicians locate historical cases resembling an index patient so they can inspect prior treatments, shared comorbidities, and recorded outcome trajectories, an instance of patient-similarity cohort retrieval [1]. Aurora implements two distinct search pipelines: the primary multi-dimensional fingerprint search (`/api/fingerprint/search`) and an embedding-plus-domain re-ranking service (`/api/ai/similarity/search`). Unlike predictive similarity models calibrated against clinical outcomes [1], Aurora returns raw cosine and domain-overlap scores for exploratory inspection only.

## Using it

1. Open `Similar patients` from the `Evidence` group in the left sidebar and select a patient (or choose `Similar patients` in a patient record's navigation list).
2. Choose between `Structured record` (multi-dimensional fingerprint search) and `AI summary` (embedding retrieval, using `Prepare this patient` or `Prepare again` when needed).
3. Under `Structured record`, select a search purpose (`Point of care`, `Tumor board`, or `Research`), match count (`Closest 5`, `10`, `25`, or `50`), and a weight preset or sliders under `Weights` (debounced by 400 ms so dragging sliders does not flood the audit log).
4. Review matched patients' composite and per-dimension scores, primary conditions, `Outcomes in this group`, and `Outcome of this patient`.
5. Select any matched patient to open their full longitudinal chart.

## Data

### Fingerprint search (`POST /api/fingerprint/search`)

- **Inputs:** `patient_id` (required), optional `weights` (`genomic`, `volumetric`, `clinical` each in `[0, 1]`), `limit` (`1`..`50`, default `10`), `context` (`point_of_care`, `tumor_board`, or `research`).
- **Tables:** reads `clinical.patient_fingerprints`, `clinical.patients`, `clinical.conditions` (top 3 newest), `clinical.outcome_trajectories`, and writes a search audit row to `clinical.similarity_searches` (`query_patient_id`, `searched_by`, `weights_used`, `weights_customized`, `context`, `result_patient_ids`, `result_scores`, `result_count`).

### Embedding similarity search (`POST /api/ai/similarity/search`)

- **Inputs:** `patient_id`, `top_k` (`1`..`100`, default `20`), optional `filters` (`age_range`, `conditions`, `genomics`).
- **Tables:** reads `clinical.patient_embeddings`, `clinical.patients`, `clinical.conditions`, `clinical.medications`, `clinical.genomic_variants`, `clinical.measurements`, and latest `outcome` clinical note (truncated to 200 characters).

## Method

### Pipeline 1: Multi-dimensional fingerprint fusion (`FingerprintService::executeSimilarityQuery`)

Only dimensions present on the query patient with positive resolved weight (`w_d > 0`) are evaluated, and candidates must share the query patient's exact `encoder_version` and have at least one weighted dimension in common:

```text
Symbols:
  D          = subset of {genomic, volumetric, clinical} where query has d and w_d > 0
  w_d        = renormalized weight for dimension d (sum_{d in D} w_d = 1)
  sim_d(q,p) = 1 - cosine_distance(vec_d(p), vec_d(q))   if candidate p also has d
               null                                       otherwise

Composite score:
  composite(q, p) = (sum_{d in D} (w_d * sim_d(q, p) if sim_d is not null else 0))
                    / (sum_{d in D} w_d)

Ordering:
  composite DESC, patient_id ASC; rounded to 4 decimal places.
```

Outside synthetic beta and non-`structured-v3` encoders, top results may also receive a 1 to 2 sentence Ollama explanation via `ai/app/services/fingerprint_explainer.py`.

### Pipeline 2: Embedding retrieval + 5-domain re-ranking (`ai/app/services/similarity_service.py`)

Retrieves `candidate_k = min(top_k * 3, 100)` nearest neighbors by `pgvector` cosine distance from `clinical.patient_embeddings` (requiring matching, non-`:latest` `model_version`), then computes five domain scores and blends `50%` embedding cosine similarity with `50%` weighted domain similarity:

```text
Domain weights:
  diagnosis = 0.30, genomics = 0.25, treatment = 0.20, labs = 0.15, demographics = 0.10

Per-domain scores:
  diagnosis, genomics, treatment, labs = Jaccard(|A intersect B| / |A union B|; 0.0 if either empty)
  demographics = min(1.0, (0.5 if sex_a = sex_b else 0.0)
                          + max(0.0, 1.0 - |age_a - age_b| / 30.0) * 0.5)

Final score:
  final = 0.5 * cosine_similarity + 0.5 * sum(weight_k * score_k)
```

### Worked example

Running `similarity_service.compute_domain_similarity` and `_compute_weighted_score` on two female patients (ages 62 and 68, `cosine_similarity = 0.80`) sharing `Lung adenocarcinoma` (1 of 3 union conditions), `Osimertinib` (1 of 2 meds), `EGFR` (1 of 2 genes), and `CEA` (1 of 3 labs):

```text
Domain scores:
  diagnosis    = 1/3 = 0.3333   (weight 0.30 -> 0.1000)
  genomics     = 1/2 = 0.5000   (weight 0.25 -> 0.1250)
  treatment    = 1/2 = 0.5000   (weight 0.20 -> 0.1000)
  labs         = 1/3 = 0.3333   (weight 0.15 -> 0.0500)
  demographics = 0.5 + (1 - 6/30)*0.5 = 0.9000 (weight 0.10 -> 0.0900)
  domain_weighted = 0.4650

Final blended score:
  0.5 * 0.80 + 0.5 * 0.4650 = 0.6325
```

## Interpretation

In `FingerprintService::executeSimilarityQuery`, a candidate missing one of the query's weighted dimensions contributes `0` for that missing dimension while keeping the full denominator `sum(w_d)`, penalizing incomplete candidates relative to candidates matching on all weighted dimensions. Similarity scores measure feature proximity only and do not guarantee comparable clinical prognosis or treatment response.

## Limits

- `POST /api/fingerprint/search` matches only across identical `encoder_version` rows; patients encoded under an older version are invisible until re-encoded.
- Missing dimensions on a candidate are treated as `0` contribution rather than renormalizing the denominator per candidate pair.
- Natural-language similarity explanations (`fingerprint_explainer.py`) are disabled when `beta.synthetic = true` or `encoder_version = 'structured-v3'`.
- `POST /api/ai/similarity/search` requires pre-computed embeddings in `clinical.patient_embeddings` with a pinned (non-`:latest`) `model_version` and rejects missing embeddings with Hypertext Transfer Protocol (HTTP) status 404.

## Access and audit

- `POST /api/fingerprint/search` requires `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300/min), `audit.phi:fingerprint` (`phi.write`), and permissions `fingerprint.view` + `fingerprint.search`; searches are also logged in `clinical.similarity_searches`.
- Proxied `POST /api/ai/similarity/search` requires `auth:sanctum`, `RequireAssignedAccount`, `throttle:30,1`, and `audit.phi:ai` (`phi.write`).

Related capabilities: [Patient fingerprint](/handbook/patient-fingerprint), [Fusion weights](/handbook/fusion-weights), [Outcome trajectories](/handbook/outcome-trajectories), [Federation](/handbook/federation).

## References

1. Sharafoddini A, Dubin JA, Lee J. Patient similarity in prediction models based on health data: a scoping review. *JMIR Medical Informatics*. 2017;5(1):e7. doi:10.2196/medinform.6730 (PMID: 28258046).

## Implementation sources

- `backend/app/Services/FingerprintService.php` (`searchSimilar`, `executeSimilarityQuery`, `enrichWithExplanations`, `logSearch`)
- `backend/app/Http/Controllers/FingerprintController.php` (`search`, `enrichSearchResults`)
- `ai/app/services/similarity_service.py` (`DOMAIN_WEIGHTS`, `compute_domain_similarity`, `_compute_weighted_score`, `search_similar`, `search_by_embedding`)
- `ai/app/services/fingerprint_explainer.py` (`explain_similarity`)
- `ai/app/routers/similarity.py` (`search_similar`, `embed_patient`, `batch_embed`, `embedding_stats`)
- `backend/routes/api.php` (Fingerprint and AI proxy route groups)
- `frontend/src/features/fingerprint/pages/SimilarityPage.tsx` (`SimilarityPage`)
- `frontend/src/features/fingerprint/components/SimilarPatientsTab.tsx` (`SimilarPatientsTab`, `useSettled`)
- `frontend/src/features/fingerprint/components/SimilarPatientCard.tsx` (`SimilarPatientCard`)
- `frontend/src/features/fingerprint/components/OutcomeSidebar.tsx` (`OutcomeSidebar`)
- `frontend/src/features/patient-profile/components/PatientsLikeThis.tsx` (`PatientsLikeThis`)
