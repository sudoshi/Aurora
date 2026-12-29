"""
Patient embedding service -- computes clinical embedding vectors from patient data.

A patient's embedding captures their clinical profile:
- Diagnosis codes and severity
- Medication history
- Procedure history
- Lab value patterns
- Genomic variants (when available)
- Imaging findings

The embedding is stored in clinical.patient_embeddings via pgvector.
"""

import logging
import math
from datetime import datetime
from typing import Any

import httpx
from sqlalchemy import text

from app.config import settings
from app.db import get_session

logger = logging.getLogger(__name__)

# Embedding dimension — SapBERT produces 768-dim vectors
EMBEDDING_DIM = 768


def _fetch_patient_data(patient_id: int) -> dict[str, Any]:
    """Fetch all clinical data for a patient from the clinical schema.

    Returns a dict with keys: demographics, conditions, medications,
    procedures, measurements, observations.
    """
    with get_session() as session:
        # Demographics
        demo_row = session.execute(
            text("""
                SELECT p.id, p.date_of_birth,
                       p.sex AS gender, p.race, p.ethnicity
                FROM clinical.patients p
                WHERE p.id = :pid
            """),
            {"pid": patient_id},
        ).fetchone()

        if demo_row is None:
            raise ValueError(f"Patient {patient_id} not found")

        age = None
        if demo_row.date_of_birth:
            today = datetime.now().date()
            dob = demo_row.date_of_birth
            age = (
                today.year
                - dob.year
                - ((today.month, today.day) < (dob.month, dob.day))
            )

        demographics = {
            "patient_id": demo_row.id,
            "age": age,
            "gender": demo_row.gender,
            "race": demo_row.race,
            "ethnicity": demo_row.ethnicity,
        }

        # Conditions
        conditions = [
            {"name": r.condition_name, "onset_date": r.onset_date, "status": r.status}
            for r in session.execute(
                text("""
                    SELECT concept_name AS condition_name, onset_date, status
                    FROM clinical.conditions
                    WHERE patient_id = :pid
                    ORDER BY onset_date DESC NULLS LAST
                """),
                {"pid": patient_id},
            ).fetchall()
        ]

        # Medications
        medications = [
            {"name": r.medication_name, "dosage": r.dosage, "status": r.status}
            for r in session.execute(
                text("""
                    SELECT drug_name AS medication_name,
                           NULLIF(CONCAT_WS(' ', dose_value, dose_unit), '') AS dosage, status
                    FROM clinical.medications
                    WHERE patient_id = :pid
                    ORDER BY start_date DESC NULLS LAST
                """),
                {"pid": patient_id},
            ).fetchall()
        ]

        # Procedures
        procedures = [
            {"name": r.procedure_name, "date": r.procedure_date}
            for r in session.execute(
                text("""
                    SELECT procedure_name, performed_date AS procedure_date
                    FROM clinical.procedures
                    WHERE patient_id = :pid
                    ORDER BY procedure_date DESC NULLS LAST
                """),
                {"pid": patient_id},
            ).fetchall()
        ]

        # Measurements (labs)
        measurements = [
            {
                "name": r.measurement_name,
                "value": r.value_numeric,
                "unit": r.unit,
                "date": r.measurement_date,
            }
            for r in session.execute(
                text("""
                    SELECT measurement_name, value_numeric, unit, measured_at AS measurement_date
                    FROM clinical.measurements
                    WHERE patient_id = :pid
                    ORDER BY measurement_date DESC NULLS LAST
                """),
                {"pid": patient_id},
            ).fetchall()
        ]

        # Observations (genomics, imaging findings, etc.)
        observations = [
            {
                "name": r.observation_name,
                "value": r.value_as_string,
                "category": r.category,
            }
            for r in session.execute(
                text("""
                    SELECT observation_name, COALESCE(value_text, value_numeric::text) AS value_as_string, category
                    FROM clinical.observations
                    WHERE patient_id = :pid
                    ORDER BY observed_at DESC NULLS LAST
                """),
                {"pid": patient_id},
            ).fetchall()
        ]

    return {
        "demographics": demographics,
        "conditions": conditions,
        "medications": medications,
        "procedures": procedures,
        "measurements": measurements,
        "observations": observations,
    }


def build_patient_text(patient_data: dict[str, Any]) -> str:
    """Create a structured text representation of a patient's clinical profile.

    This text is used as input to the embedding model. The structured format
    ensures consistent encoding across patients.

    Example output:
        Demographics: 67yo Male
        Conditions: Type 2 Diabetes Mellitus (2019), Hypertension (2015)
        Medications: Metformin 1000mg, Lisinopril 20mg
        Procedures: Right upper lobectomy (2025)
        Key Labs: HbA1c 7.2, Creatinine 1.1
        Genomic: EGFR L858R mutation, PD-L1 TPS 80%
    """
    sections: list[str] = []

    # Demographics
    demo = patient_data.get("demographics", {})
    age_str = f"{demo['age']}yo" if demo.get("age") is not None else "Unknown age"
    gender_str = demo.get("gender") or "Unknown"
    sections.append(f"Demographics: {age_str} {gender_str}")

    # Conditions
    conditions = patient_data.get("conditions", [])
    if conditions:
        parts = []
        for c in conditions:
            name = c["name"]
            year = ""
            if c.get("onset_date"):
                onset = c["onset_date"]
                year = f" ({onset.year if hasattr(onset, 'year') else str(onset)[:4]})"
            parts.append(f"{name}{year}")
        sections.append(f"Conditions: {', '.join(parts)}")

    # Medications
    active_meds = [
        m for m in patient_data.get("medications", []) if m.get("status") == "active"
    ]
    if active_meds:
        parts = []
        for m in active_meds:
            name = m["name"]
            dosage = f" {m['dosage']}" if m.get("dosage") else ""
            parts.append(f"{name}{dosage}")
        sections.append(f"Medications: {', '.join(parts)}")

    # Procedures
    procedures = patient_data.get("procedures", [])
    if procedures:
        parts = []
        for p in procedures:
            name = p["name"]
            year = ""
            if p.get("date"):
                date_val = p["date"]
                year = f" ({date_val.year if hasattr(date_val, 'year') else str(date_val)[:4]})"
            parts.append(f"{name}{year}")
        sections.append(f"Procedures: {', '.join(parts)}")

    # Key Labs (most recent values)
    measurements = patient_data.get("measurements", [])
    if measurements:
        # Deduplicate by name, keeping most recent
        seen: set[str] = set()
        parts = []
        for m in measurements:
            name = m["name"]
            if name in seen:
                continue
            seen.add(name)
            val = m.get("value")
            if val is not None:
                unit = f" {m['unit']}" if m.get("unit") else ""
                parts.append(f"{name} {val}{unit}")
            if len(parts) >= 10:
                break
        if parts:
            sections.append(f"Key Labs: {', '.join(parts)}")

    # Genomic / observations
    observations = patient_data.get("observations", [])
    if observations:
        genomic = [o for o in observations if o.get("category") == "genomic"]
        imaging = [o for o in observations if o.get("category") == "imaging"]
        other = [
            o for o in observations if o.get("category") not in ("genomic", "imaging")
        ]

        if genomic:
            parts = []
            for o in genomic:
                val = o.get("value", "")
                parts.append(f"{o['name']} {val}".strip())
            sections.append(f"Genomic: {', '.join(parts)}")

        if imaging:
            parts = []
            for o in imaging:
                val = o.get("value", "")
                parts.append(f"{o['name']} {val}".strip())
            sections.append(f"Imaging: {', '.join(parts)}")

        if other:
            parts = []
            for o in other:
                val = o.get("value", "")
                parts.append(f"{o['name']} {val}".strip())
            sections.append(f"Observations: {', '.join(parts)}")

    return "\n".join(sections)


def _checked_embedding(values: Any) -> list[float]:
    """pgvector cosine search requires a finite, nonzero vector of the right width."""
    if (
        not isinstance(values, (list, tuple))
        or len(values) != EMBEDDING_DIM
        or not all(
            type(value) in (int, float)
            and math.isfinite(value)
            and abs(value) <= 3.4e38
            for value in values
        )
        or not any(values)
    ):
        raise ValueError("Invalid embedding dimensions or values")
    return [float(value) for value in values]


async def _embedding_with_model(
    text: str, *, encoder: str | None = None
) -> tuple[list[float], str]:
    """Return the encoder that actually generated the vector, including fallback."""
    if encoder != "ollama":
        try:
            from app.services.sapbert import get_sapbert_service

            vector = get_sapbert_service().encode_single(text)
            return _checked_embedding(vector), settings.sapbert_model
        except Exception as exc:
            logger.info("Local encoder unavailable (%s)", type(exc).__name__)

    if encoder == "sapbert":
        raise RuntimeError("Configured local encoder is unavailable")
    if not settings.ollama_model or not settings.ollama_base_url:
        raise RuntimeError("No embedding backend available")
    try:
        async with httpx.AsyncClient(
            timeout=settings.ollama_timeout, trust_env=False
        ) as client:
            response = await client.post(
                f"{settings.ollama_base_url}/api/embed",
                json={"model": settings.ollama_model, "input": text},
            )
            response.raise_for_status()
            data = response.json()
            if data.get("model", settings.ollama_model) != settings.ollama_model:
                raise ValueError("Unexpected embedding model")
            values = data.get("embeddings")
            if not isinstance(values, list) or len(values) != 1:
                raise ValueError("Expected one embedding")
            return _checked_embedding(values[0]), f"ollama/{settings.ollama_model}"
    except Exception as exc:
        logger.warning("Embedding unavailable (%s)", type(exc).__name__)
        raise RuntimeError("No embedding backend available") from None


async def compute_embedding(text: str) -> list[float]:
    """Return only the vector for callers that do not persist a model version."""
    vector, _ = await _embedding_with_model(text)
    return vector


def _store_embedding(
    patient_id: int,
    embedding: list[float],
    model_name: str,
) -> None:
    """Store or update a patient embedding in clinical.patient_embeddings."""
    embedding_str = "[" + ",".join(str(x) for x in _checked_embedding(embedding)) + "]"

    with get_session() as session:
        session.execute(
            text("""
                INSERT INTO clinical.patient_embeddings
                    (patient_id, embedding, model_version, computed_at, created_at, updated_at)
                VALUES
                    (:pid, CAST(:embedding AS vector), :model, NOW(), NOW(), NOW())
                ON CONFLICT (patient_id) DO UPDATE SET
                    embedding = excluded.embedding, model_version = excluded.model_version,
                    computed_at = excluded.computed_at, updated_at = excluded.updated_at
            """),
            {
                "pid": patient_id,
                "embedding": embedding_str,
                "model": model_name,
            },
        )


async def embed_patient(patient_id: int) -> list[float]:
    """Full embedding pipeline for a single patient.

    1. Fetch clinical data from the database
    2. Build text representation
    3. Compute embedding vector
    4. Store in patient_embeddings table
    5. Return the embedding
    """
    patient_data = _fetch_patient_data(patient_id)
    patient_text = build_patient_text(patient_data)

    if not patient_text.strip():
        raise ValueError(f"Patient {patient_id} has no clinical data to embed")

    embedding, model_name = await _embedding_with_model(patient_text)
    _store_embedding(patient_id, embedding, model_name)

    logger.info(
        "Stored embedding (%d dims, model=%s)",
        len(embedding),
        model_name,
    )
    return embedding


async def embed_all_patients() -> dict[str, int]:
    """Batch-embed all patients that do not yet have embeddings.

    Returns a dict with total, embedded, failed, and skipped counts.
    """
    with get_session() as session:
        rows = session.execute(
            text("""
                SELECT p.id
                FROM clinical.patients p
                LEFT JOIN clinical.patient_embeddings pe ON pe.patient_id = p.id
                WHERE pe.embedding IS NULL
                ORDER BY p.id
            """)
        ).fetchall()

    patient_ids = [r.id for r in rows]
    total = len(patient_ids)
    embedded = 0
    failed = 0

    logger.info("Batch embedding %d patients without embeddings", total)

    for pid in patient_ids:
        try:
            await embed_patient(pid)
            embedded += 1
        except Exception as e:
            logger.warning("Patient embedding failed (%s)", type(e).__name__)
            failed += 1

    logger.info(
        "Batch embedding complete: %d embedded, %d failed out of %d",
        embedded,
        failed,
        total,
    )
    return {
        "total": total,
        "embedded": embedded,
        "failed": failed,
        "skipped": 0,
    }


async def embed_patients_by_ids(patient_ids: list[int]) -> dict[str, int]:
    """Embed a specific list of patients.

    Returns a dict with total, embedded, failed, and skipped counts.
    """
    total = len(patient_ids)
    embedded = 0
    failed = 0
    skipped = 0

    for pid in patient_ids:
        try:
            await embed_patient(pid)
            embedded += 1
        except ValueError as e:
            # Patient not found or no data
            logger.warning("Patient embedding skipped (%s)", type(e).__name__)
            skipped += 1
        except Exception as e:
            logger.warning("Patient embedding failed (%s)", type(e).__name__)
            failed += 1

    return {
        "total": total,
        "embedded": embedded,
        "failed": failed,
        "skipped": skipped,
    }
