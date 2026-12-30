---
id: fusion-weights
title: Fusion weights
section: Similarity and outcomes
order: 620
route: /similarity
status: available
summary: Configures preset and per-search genomic, volumetric, and clinical weights for similarity search, automatically renormalizing across available dimensions.
---

## Purpose

Fusion weights let clinicians emphasize the modality most relevant to a clinical question during [Similar patient search](/handbook/similar-patient-search) (for example, weighting genomics more heavily in a molecular tumor board or imaging volumetrics during radiology review), implementing late-fusion linear weighting across independent modality representations [1] while ensuring weights remain normalized whenever a query patient lacks one or two dimensions. Unlike learned cross-modal attention or joint-fusion architectures reviewed by Huang et al. [1], Aurora applies fixed user-chosen scalar weights to independent cosine similarities.

## Using it

1. Open `Similar patients` from the `Evidence` group in the left sidebar (or choose `Similar patients` in a patient record's navigation list) and locate the `Weights` panel showing the active preset (`Balanced`, `Genomics-First`, or `Volumetric`) and workspace default.
2. Click a weight preset chip or drag the `Genomic`, `Volumetric`, or `Clinical` slider (`0%` to `100%`); moving one slider proportionally redistributes the remaining weight across the other two dimensions so the total stays `100%`.
3. After a brief pause without slider motion, Aurora runs the similarity search, automatically zeroing any dimension missing on the query patient and renormalizing the remaining weights to sum to `100%`.
4. Check the displayed effective weights alongside the results to confirm which dimensions contributed to the match.

## Data

Presets are stored in `clinical.fusion_weight_configs` (`FusionWeightConfig`) and seeded by `FusionWeightConfigSeeder`:

| Preset | `genomic_weight` | `volumetric_weight` | `clinical_weight` | `is_active` default | Outcome weights (`tumor`, `tolerance`, `lab`, `stability`, `care`) |
|---|---|---|---|---|---|
| `Balanced` | `0.3400` | `0.3300` | `0.3300` | `true` | `0.30`, `0.20`, `0.20`, `0.15`, `0.15` |
| `Genomics-First` | `0.5000` | `0.2500` | `0.2500` | `false` | `0.30`, `0.20`, `0.20`, `0.15`, `0.15` |
| `Volumetric` | `0.2500` | `0.5000` | `0.2500` | `false` | `0.40`, `0.15`, `0.15`, `0.15`, `0.15` |

Read endpoints:
- `GET /api/fingerprint/weights`: lists all preset configurations (`FusionWeightConfig::presets()`).
- `GET /api/fingerprint/weights/active`: returns the currently active configuration (`FusionWeightConfig::active()->first()`).

## Method

### Weight resolution and renormalization (`FingerprintService::resolveWeights`)

```text
Symbols:
  custom = request.weights (optional partial or full map over {genomic, volumetric, clinical})
  avail  = {genomic_available, volumetric_available, clinical_available} of query patient

Step 1 (base weights):
  If custom is non-empty:
      w = {genomic: 0, volumetric: 0, clinical: 0} overlaid with custom
  Else:
      w = active preset dimension_weights
          (fallback {genomic: 0.34, volumetric: 0.33, clinical: 0.33} if none active)

Step 2 (availability mask):
  For each d in {genomic, volumetric, clinical}:
      if avail[d] = false: w[d] = 0

Step 3 (renormalization):
  S = w[genomic] + w[volumetric] + w[clinical]
  If S > 0:
      w[d] = w[d] / S   for each d
  Else:
      search returns empty results with error "Give an available dimension a positive weight."
```

### Worked example

Suppose a patient has `genomic_available = true`, `volumetric_available = false`, `clinical_available = true`, and the search uses the `Genomics-First` preset (`0.50`, `0.25`, `0.25`):

```text
Base weights:       genomic = 0.50, volumetric = 0.25, clinical = 0.25
Mask missing vol:   genomic = 0.50, volumetric = 0.00, clinical = 0.25
Sum S:              0.50 + 0.00 + 0.25 = 0.75
Renormalized:       genomic = 0.50 / 0.75 = 0.6667,
                    volumetric = 0.0000,
                    clinical = 0.25 / 0.75 = 0.3333
```

## Interpretation

When a caller passes a partial `weights` map (for example, `{"genomic": 0.8}` alone), unspecified dimensions default to `0`, so the search compares only the specified dimension(s). Every search records both `weights_used` and `weights_customized` in `clinical.similarity_searches`.

## Limits

- No API endpoint exists to create, update, or switch the active `FusionWeightConfig` preset at runtime; only `GET /api/fingerprint/weights` and `GET /api/fingerprint/weights/active` are exposed, while custom weights are supplied per search request.
- Although `FusionWeightConfigSeeder` stores `outcome_weights` on each preset (for example, `0.40` `tumor_response` on `Volumetric`), `ai/app/services/outcome_computer.py` uses its hardcoded `OUTCOME_WEIGHTS` (`0.30`, `0.20`, `0.20`, `0.15`, `0.15`) and does not read `fusion_weight_configs.outcome_weights`.

## Access and audit

`GET /api/fingerprint/weights` and `GET /api/fingerprint/weights/active` require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), `permission:fingerprint.view`, and `audit.phi:fingerprint` (`LogPhiAccess`, `phi.access`).

Related capabilities: [Patient fingerprint](/handbook/patient-fingerprint), [Similar patient search](/handbook/similar-patient-search), [Outcome trajectories](/handbook/outcome-trajectories).

## References

1. Huang SC, Pareek A, Seyyedi S, Banerjee I, Lungren MP. Fusion of medical imaging and electronic health records using deep learning: a systematic review and implementation guidelines. *npj Digital Medicine*. 2020. doi:10.1038/s41746-020-00341-z (PMID: 33083571).

## Implementation sources

- `backend/app/Services/FingerprintService.php` (`resolveWeights`)
- `backend/app/Http/Controllers/FingerprintController.php` (`listWeights`, `activeWeights`)
- `backend/database/seeders/FusionWeightConfigSeeder.php`
- `backend/routes/api.php` (Fingerprint route group)
- `frontend/src/features/fingerprint/components/WeightControls.tsx` (`WeightControls`)
- `frontend/src/features/fingerprint/lib/similarity.ts` (`DIMENSIONS`, `EQUAL_WEIGHTS`, `weightsOf`, `sameWeights`, `rebalance`)
