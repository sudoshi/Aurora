---
id: patient-fingerprint
title: Patient fingerprint
section: Similarity and outcomes
order: 600
route: /similarity
status: available
summary: Encodes a patient's genomic, volumetric imaging, and clinical records into three 256-dimensional L2-normalized vectors with versioned provenance and confidence.
---

## Purpose

Patient fingerprint builds a multi-modal numeric representation of a patient across three independent dimensions (`genomic`, `volumetric`, and `clinical`), following the clinical patient-representation concept popularized by unsupervised EHR embedding work [1] while departing from neural autoencoders by using deterministic slot-encoded 256-dimensional vectors (`structured-v3`) in the synthetic beta. Storing each dimension separately allows similarity search to compare patients on whichever dimensions both patients share and to reweight dimensions dynamically without re-encoding.

## Using it

1. Open `Similar patients` from the `Evidence` group in the left sidebar (or choose `Similar patients` in a patient record's navigation list).
2. Inspect workspace coverage figures (`Patients encoded`, `With genomic data`, `With volumetric data`, `With clinical data`, `With all three`, and `Outcomes assessed`) at the top of `Similar patients`.
3. Choose a patient to view their fingerprint banner (`Genomic`, `Volumetric`, `Clinical` availability, confidence scores, and encoder version); if your account is permitted to encode patients, encode or re-encode that patient's structured record.
4. If your account has batch encoding permission, click `Encode patients` to open the batch encoding dialog (`Choose all` / `Choose none` across the roster, replacing prior fingerprints and reporting any skipped patients with empty records).

## Data

Stored in `clinical.patient_fingerprints` (`PatientFingerprint`):

| Column group | Columns | Notes |
|---|---|---|
| Per-dimension availability | `genomic_available`, `volumetric_available`, `clinical_available` | Boolean mask; a dimension with no qualifying records stays `false` and `null`. |
| Per-dimension vectors | `genomic_vector`, `volumetric_vector`, `clinical_vector` | `pgvector` 256-dimensional L2-normalized vectors (`VECTOR_DIM = 256`); never returned to browser API callers. |
| Per-dimension confidence and timestamp | `*_confidence` (`decimal(5,4)` in `[0, 1]`), `*_encoded_at` | Confidence reflects input data richness, not predictive accuracy. |
| Version | `encoder_version` | `structured-v3` in structured mode, or `(ollama\|sapbert)-v3-<16-hex-sha256>` when text embeddings are enabled outside synthetic beta. |

## Method

### Vector layout and encoder modes (`ai/app/services/fingerprint_encoder.py`)

Each dimension builds a `256`-element vector `[structured(64) | text_embedding(192)]` and applies L2 normalization (`vec / ||vec||_2` in float64). In `structured` mode (`encoder_version = 'structured-v3'`), the 192 text dimensions are zero-filled and no hash-based pseudo-embedding is substituted. In `ollama` or `sapbert` mode (outside synthetic beta), the first 192 components of the configured text embedding fill indices `64..255`.

### Structured feature formulas (indices `0..63`)

```text
Genomic dimension (requires >= 1 variant with non-empty gene):
  s[0] = min(n_variants / 50, 1.0)
  s[1] = min(n_recorded_PLP / 10, 1.0)    (labels in {pathogenic, likely_pathogenic, pathogenic/likely_pathogenic,
                                            oncogenic, likely_oncogenic, oncogenic/likely_oncogenic})
  s[2] = min(n_VUS / 20, 1.0)             (labels in {vus, uncertain_significance})
  s[3] = n_unique_genes / n_variants
  s[4..7] = fraction of variants with type in {snv, indel, fusion, cnv}
  s[8] = mean(allele_frequency) over non-null values (0.0 if none)
  confidence = round(min(1.0, 0.3 + (n_variants / 15) * 0.4 + (n_recorded_PLP / 3) * 0.3), 4)

Volumetric dimension (requires >= 1 imaging study; excludes source_type = 'ai_extraction'):
  s[0] = min(n_studies / 10, 1.0)
  s[1..3] = indicators for modality CT, MR/MRI, PET/PT (1.0 or 0.0)
  s[4] = min(sum(volume_mm3) / 100000, 1.0)
  s[5] = min(max(volume_mm3) / 50000, 1.0)
  s[6] = min(n_volumes / 10, 1.0)
  s[7] = min(mean(RECIST_mm) / 100, 1.0)  (measurement_type = 'recist', unit mm or cm*10)
  s[8] = min(n_measurements / 20, 1.0)
  confidence = round(min(1.0, 0.2 + (n_studies / 4) * 0.3 + (n_volumes / 5) * 0.3 + (n_measurements / 10) * 0.2), 4)

Clinical dimension (requires >= 1 condition, medication, drug era, measurement, or visit):
  s[0..4] = min(count / cap, 1.0) for conditions(/10), medications(/10), drug_eras(/5),
            measurements(/20), visits(/10)
  s[5..7] = indicators for condition domain in {oncology, surgical, rare_disease}
  s[8..9] = fraction of visits with visit_type = emergency, inpatient
  s[10..11] = fraction of medications with status = active, discontinued
  data_points = n_conditions + n_medications + n_measurements + n_visits
  confidence = round(min(1.0, 0.2 + (data_points / 30) * 0.8), 4)
```

### Atomic validation and write (`FingerprintService::encodePatient`)

Laravel gathers all three dimension responses before writing so a partial provider outage never mixes old and new encoder versions. Each returned vector must contain exactly 256 finite values in `[-1, 1]` with at least one non-zero entry, a supported `encoder_version`, and `confidence` in `[0, 1]`. All non-null dimensions must share the same `encoder_version` before `PatientFingerprint::upsert` runs.

### Worked example

Running `ai/app/services/fingerprint_encoder.py::encode_genomic` via `ai/.venv/bin/python` in `structured-v3` mode on 3 SNV variants (`EGFR p.Leu858Arg` oncogenic AF `0.42`, `TP53 p.Arg175His` likely_pathogenic AF `0.38`, `KRAS p.Gly12Val` VUS AF `0.10`):

```text
Raw structured slots (both oncogenic and likely_pathogenic count in s[1]):
  s[0] = 3 / 50 = 0.06       s[1] = 2 / 10 = 0.20      s[2] = 1 / 20 = 0.05
  s[3] = 3 / 3  = 1.00       s[4] = 3 / 3  = 1.00      s[8] = (0.42 + 0.38 + 0.10) / 3 = 0.30
  All other 250 slots = 0.0

L2 norm = sqrt(0.06^2 + 0.20^2 + 0.05^2 + 1^2 + 1^2 + 0.30^2) = 1.46154...
Normalized head: [0.041053, 0.136842, 0.034210, 0.684210, 0.684210, 0, 0, 0, 0.205263, ...]
Confidence: min(1.0, 0.3 + (3/15)*0.4 + (2/3)*0.3) = 0.58
```

## Interpretation

In `structured-v3` mode (the only version accepted in synthetic beta by `PatientFingerprint::supportsVersion`), fingerprints compare summary counts, distributions, and flags (for example, variant count, modality mix, visit-type fractions) rather than gene identity or specific diagnosis names.

## Limits

- In synthetic beta (`beta.synthetic = true`), only `structured-v3` vectors are treated as usable (`PatientFingerprint::supportsVersion`); `ollama-v3-*`, `sapbert-v3-*`, and older `*-v2*` vectors are ignored.
- `structured-v3` does not encode specific gene symbols, specific drugs, or specific diagnosis concepts in its 64 structured slots; two patients with identical variant counts and types in different genes yield identical `structured-v3` genomic vectors.
- `encodeBatch` processes up to `100` distinct patients sequentially and halts on the first `DomainException` (HTTP 422) or encoder error (HTTP 503), reporting `completed` and `stopped_at_index`.
- Direct browser proxy access to `/api/ai/fingerprint/*` is blocked with HTTP 404 by `AiProxyController` so internal vectors never leave the server.

## Access and audit

All fingerprint routes require `auth:sanctum`, `RequireAssignedAccount`, `throttle:api` (300 requests per minute per authenticated user), `audit.phi:fingerprint` (`LogPhiAccess`), and Spatie permissions:

| Method | Endpoint | Required permission | Audit action |
|---|---|---|---|
| `GET` | `/api/fingerprint/patients/{id}`, `/api/fingerprint/stats` | `fingerprint.view` | `phi.access` |
| `POST` | `/api/fingerprint/patients/{id}/encode` | `fingerprint.view` + `fingerprint.encode` | `phi.write` |
| `POST` | `/api/fingerprint/encode-batch` | `fingerprint.view` + `fingerprint.admin` | `phi.write` |

Related capabilities: [Similar patient search](/handbook/similar-patient-search), [Fusion weights](/handbook/fusion-weights), [Outcome trajectories](/handbook/outcome-trajectories).

## References

1. Miotto R, Li L, Wang B, Kidd BA, Dudley JT. Deep Patient: an unsupervised representation to predict the future of patients from the electronic health records. *Scientific Reports*. 2016. doi:10.1038/srep26094 (PMID: 27185194).

## Implementation sources

- `backend/app/Services/FingerprintService.php` (`encodePatient`, `encodeDimension`, `encodeGenomicDimension`, `encodeVolumetricDimension`, `encodeClinicalDimension`, `getStats`)
- `backend/app/Http/Controllers/FingerprintController.php` (`showFingerprint`, `encode`, `encodeBatch`, `stats`)
- `backend/app/Models/Clinical/PatientFingerprint.php` (`isUsable`, `supportsVersion`)
- `ai/app/services/fingerprint_encoder.py` (`VECTOR_DIM`, `encoder_version`, `encode_genomic`, `encode_volumetric`, `encode_clinical`, `_normalize`)
- `ai/app/services/variant_labels.py` (`DISEASE_CAUSING_LABELS`)
- `ai/app/routers/fingerprint.py`
- `backend/routes/api.php` (Fingerprint route group)
- `frontend/src/features/fingerprint/pages/SimilarityPage.tsx` (`SimilarityPage`, `Coverage`)
- `frontend/src/features/fingerprint/components/FingerprintBanner.tsx` (`FingerprintBanner`)
- `frontend/src/features/fingerprint/components/EncodeBatchDialog.tsx` (`EncodeBatchDialog`)
