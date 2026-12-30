"""Versioned structured fingerprints with opt-in text encoders.

The first 64 fields describe available records. Structured mode leaves the
text component empty. It never substitutes a hash for semantic similarity.
"""

import hashlib
import re
from typing import Any

import numpy as np

from app.config import settings
from app.services.embedding_service import _embedding_with_model
from app.services.variant_labels import DISEASE_CAUSING_LABELS

VECTOR_DIM = 256


def _normalize(vec: np.ndarray) -> np.ndarray:
    """L2-normalize a vector."""
    if not np.isfinite(vec).all():
        raise ValueError("Non-finite feature value")
    norm = np.linalg.norm(vec.astype(np.float64))
    if norm == 0:
        return vec
    return vec / norm


def _to_pgvector_string(vec: np.ndarray) -> str:
    """Convert numpy array to pgvector-compatible string."""
    return "[" + ",".join(f"{v:.6f}" for v in vec) + "]"


def encoder_version() -> str:
    """The DB stores one encoder version for all three dimensions."""
    mode = settings.fingerprint_encoder
    if mode == "structured":
        return "structured-v3"
    model = settings.ollama_model if mode == "ollama" else settings.sapbert_model
    label = hashlib.sha256(model.encode("utf-8")).hexdigest()[:16]
    return f"{mode}-v3-{label}"


async def _text_features(text: str) -> np.ndarray:
    mode = settings.fingerprint_encoder
    if mode == "structured":
        return np.zeros(192, dtype=np.float32)
    vector, _ = await _embedding_with_model(text, encoder=mode)
    return np.array(vector[:192], dtype=np.float32)


async def encode_genomic(
    patient_id: int,
    variants: list[dict[str, Any]],
) -> tuple[str, float]:
    """Encode genomic profile into a 256-dim vector.

    Combines:
    1. Structured features: variant count and recorded significance distribution
    2. Optional versioned text features. Structured mode pads with zeros.

    Returns (pgvector_string, confidence).
    """
    if not variants:
        raise ValueError("No variants to encode")

    # Build structured feature vector (first 64 dims)
    n_variants = len(variants)
    genes = {str(v["gene"]).strip().upper() for v in variants if v.get("gene")}
    # Match RecordedSignificance in the profile. Never infer clinical actionability
    # or count a substring inside a conflicting or qualified label.
    labels = [
        re.sub(
            r"[\s_]+", "_", (v.get("clinical_significance") or "").strip().casefold()
        )
        for v in variants
    ]
    recorded = sum(label in DISEASE_CAUSING_LABELS for label in labels)
    vus_count = sum(label in {"vus", "uncertain_significance"} for label in labels)

    # Variant type distribution
    type_counts: dict[str, int] = {}
    for v in variants:
        vtype = (v.get("variant_type") or "unknown").strip().casefold()
        type_counts[vtype] = type_counts.get(vtype, 0) + 1

    structured = np.zeros(64, dtype=np.float32)
    structured[0] = min(n_variants / 50.0, 1.0)  # normalized variant count
    structured[1] = min(recorded / 10.0, 1.0)  # Recorded pathogenic or oncogenic labels
    structured[2] = min(vus_count / 20.0, 1.0)  # normalized VUS count
    structured[3] = len(genes) / max(n_variants, 1)  # gene diversity
    structured[4] = type_counts.get("snv", 0) / max(n_variants, 1)
    structured[5] = type_counts.get("indel", 0) / max(n_variants, 1)
    structured[6] = type_counts.get("fusion", 0) / max(n_variants, 1)
    structured[7] = type_counts.get("cnv", 0) / max(n_variants, 1)

    # Mean allele frequency
    afs = [
        float(v["allele_frequency"])
        for v in variants
        if v.get("allele_frequency") is not None
    ]
    structured[8] = float(np.mean(afs)) if afs else 0.0

    # Build text representation for embedding (remaining 192 dims)
    gene_variant_strs = []
    for v in variants:
        parts = [v.get("gene", "")]
        if v.get("variant"):
            parts.append(v["variant"])
        if v.get("clinical_significance"):
            parts.append(v["clinical_significance"])
        gene_variant_strs.append(" ".join(parts))

    text = (
        f"Genomic profile: {n_variants} variants, {recorded} with a recorded P/LP label. "
        + "; ".join(
            gene_variant_strs[:15]  # cap to avoid token limits
        )
    )

    emb = await _text_features(text)

    # Concatenate: [structured(64) | embedding(192)] = 256
    combined = _normalize(np.concatenate([structured, emb]))

    # Confidence based on data richness
    confidence = min(1.0, 0.3 + (n_variants / 15.0) * 0.4 + (recorded / 3.0) * 0.3)

    return _to_pgvector_string(combined), round(confidence, 4)


async def encode_volumetric(
    patient_id: int,
    studies: list[dict[str, Any]],
) -> tuple[str, float]:
    """Encode imaging/volumetric data into a 256-dim vector.

    Combines:
    1. Structured features: study count, modality mix, tumor volumes, RECIST
    2. Text embedding: imaging summary via Ollama

    Returns (pgvector_string, confidence).
    """
    if not studies:
        raise ValueError("No imaging studies to encode")

    # Structured features (first 64 dims)
    structured = np.zeros(64, dtype=np.float32)
    structured[0] = min(len(studies) / 10.0, 1.0)  # study count

    modalities = [s.get("modality") or "unknown" for s in studies]
    structured[1] = 1.0 if "CT" in modalities else 0.0
    structured[2] = 1.0 if "MRI" in modalities or "MR" in modalities else 0.0
    structured[3] = 1.0 if "PET" in modalities or "PT" in modalities else 0.0

    # Aggregate measurements and segmentations
    all_volumes = []
    all_recist = []
    total_measurements = 0

    for study in studies:
        for seg in study.get("segmentations", []):
            vol = seg.get("volume_mm3")
            if vol is not None and np.isfinite(vol) and vol >= 0:
                all_volumes.append(vol)

        for meas in study.get("measurements", []):
            total_measurements += 1
            if str(meas.get("measurement_type")).casefold() == "recist":
                val = meas.get("value_numeric")
                unit = str(meas.get("unit")).strip().casefold()
                if (
                    val is not None
                    and np.isfinite(val)
                    and val >= 0
                    and unit in ("mm", "cm")
                ):
                    all_recist.append(val * 10 if unit == "cm" else val)

    if all_volumes:
        structured[4] = min(
            np.sum(all_volumes) / 100000.0, 1.0
        )  # aggregate recorded volumes
        structured[5] = min(
            np.max(all_volumes) / 50000.0, 1.0
        )  # largest recorded volume
        structured[6] = min(len(all_volumes) / 10.0, 1.0)  # volume count

    if all_recist:
        structured[7] = min(np.mean(all_recist) / 100.0, 1.0)

    structured[8] = min(total_measurements / 20.0, 1.0)

    # Text representation
    body_parts = {s.get("body_part") or "unknown" for s in studies}
    text = (
        f"Imaging profile: {len(studies)} studies, modalities: {', '.join(sorted(set(modalities)))}. "
        f"Body parts: {', '.join(sorted(body_parts))}. "
        f"Segmentations: {len(all_volumes)}, total recorded volume: {sum(all_volumes):.0f}mm³. "
        f"Measurements: {total_measurements}."
    )

    emb = await _text_features(text)

    combined = _normalize(np.concatenate([structured, emb]))

    confidence = min(
        1.0,
        0.2
        + (len(studies) / 4.0) * 0.3
        + (len(all_volumes) / 5.0) * 0.3
        + (total_measurements / 10.0) * 0.2,
    )

    return _to_pgvector_string(combined), round(confidence, 4)


async def encode_clinical(
    patient_id: int,
    conditions: list[dict],
    medications: list[dict],
    drug_eras: list[dict],
    measurements: list[dict],
    visits: list[dict],
) -> tuple[str, float]:
    """Encode clinical trajectory into a 256-dim vector.

    Returns (pgvector_string, confidence).
    """
    has_any = conditions or medications or measurements or drug_eras or visits

    if not has_any:
        raise ValueError("No clinical data to encode")

    # Structured features (first 64 dims)
    structured = np.zeros(64, dtype=np.float32)
    structured[0] = min(len(conditions) / 10.0, 1.0)
    structured[1] = min(len(medications) / 10.0, 1.0)
    structured[2] = min(len(drug_eras) / 5.0, 1.0)
    structured[3] = min(len(measurements) / 20.0, 1.0)
    structured[4] = min(len(visits) / 10.0, 1.0)

    # Condition domains
    domains = {c.get("domain", "") for c in conditions}
    structured[5] = 1.0 if "oncology" in domains else 0.0
    structured[6] = 1.0 if "surgical" in domains else 0.0
    structured[7] = 1.0 if "rare_disease" in domains else 0.0

    # Visit type distribution
    visit_types = [v.get("visit_type", "") for v in visits]
    structured[8] = sum(1 for t in visit_types if t == "emergency") / max(
        len(visits), 1
    )
    structured[9] = sum(1 for t in visit_types if t == "inpatient") / max(
        len(visits), 1
    )

    # Medication status distribution
    med_statuses = [m.get("status", "") for m in medications]
    structured[10] = sum(1 for s in med_statuses if s == "active") / max(
        len(medications), 1
    )
    structured[11] = sum(1 for s in med_statuses if s == "discontinued") / max(
        len(medications), 1
    )

    # Text representation
    condition_names = [c.get("concept_name", "") for c in conditions[:10]]
    drug_names = [m.get("drug_name", "") for m in medications[:10]]

    text = (
        f"Clinical profile: {len(conditions)} conditions ({', '.join(condition_names)}), "
        f"{len(medications)} medications ({', '.join(drug_names)}), "
        f"{len(visits)} visits, {len(measurements)} lab measurements."
    )

    emb = await _text_features(text)

    combined = _normalize(np.concatenate([structured, emb]))

    data_points = len(conditions) + len(medications) + len(measurements) + len(visits)
    confidence = min(1.0, 0.2 + (data_points / 30.0) * 0.8)

    return _to_pgvector_string(combined), round(confidence, 4)
