"""Imaging AI router for segmentation, volumetrics, response assessment, and feature extraction."""

import asyncio
import json
from typing import Any

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from pydantic import BaseModel, Field

import httpx

from app.config import settings
from app.db import get_engine
from app.services.segmentation_service import run_segmentation
from app.services.volumetric_service import compute_volume
from app.services.response_assessment import assess_response

router = APIRouter()


# ── Provenance / verification disclaimers ────────────────────────────────────
#
# Aurora's imaging AI outputs are NOT verified clinical measurements. Every
# response carries machine-readable provenance flags (``data_source``,
# ``verified``, ``disclaimer``) so no consumer can mistake mock or AI-derived
# output for a verified clinical finding.

SEGMENTATION_DISCLAIMER = (
    "Experimental: simulated segmentation, not a verified clinical measurement. "
    "Research use only."
)
VOLUME_DISCLAIMER = (
    "Computed from stored measurements; not an independently verified clinical "
    "measurement. Research use only."
)
FEATURE_DISCLAIMER = "AI-generated; not a verified clinical finding. Research use only."
RESPONSE_DISCLAIMER = (
    "Rule-based response category from stored measurements; clinical "
    "interpretation required. Research use only."
)


# ── Request / Response Models ────────────────────────────────────────────────


class SegmentRequest(BaseModel):
    study_id: int
    body_site: str = Field(..., min_length=1, max_length=100)
    algorithm: str | None = None


class StructureResult(BaseModel):
    name: str
    volume_cm3: float
    confidence: float


class SegmentResponse(BaseModel):
    segmentation_id: str
    study_id: int
    body_site: str
    algorithm: str
    structures: list[StructureResult]
    structure_count: int
    ai_analysis: dict[str, Any] | None = None
    # "ok" when the ai_analysis narrative came from the LLM; "degraded" when
    # Ollama was unavailable and canned fallback text was substituted. The
    # structures/volumes are deterministic and unaffected either way.
    ai_status: str = "ok"
    data_source: str
    mock: bool = True
    computed: bool = False
    verified: bool = False
    disclaimer: str


class VolumeRequest(BaseModel):
    study_id: int
    measurement_type: str = Field(..., pattern="^(tumor_volume|organ_volume)$")


class VolumeResponse(BaseModel):
    study_id: int
    measurement_type: str
    volume_cm3: float | None = None
    longest_diameter_mm: float | None = None
    perpendicular_diameter_mm: float | None = None
    measurement_count: int
    source_date: str | None = None
    source_target: int | None = None
    source_site: str | None = None
    source_side: str | None = None
    interpretation: str | None = None
    data_source: str
    verified: bool = False
    disclaimer: str


class ResponseRequest(BaseModel):
    patient_id: int
    baseline_study_id: int
    current_study_id: int
    criteria: str = Field(..., pattern="^(recist|lugano|deauville|rano)$")


class MeasurementComparison(BaseModel):
    baseline_sum_diameters: float | None = None
    current_sum_diameters: float | None = None
    baseline_target_count: int = 0
    current_target_count: int = 0


class ResponseResult(BaseModel):
    patient_id: int
    baseline_study_id: int
    current_study_id: int
    criteria: str
    response_category: str  # CR, PR, SD, PD, NE
    rationale: str
    percent_change: float | None = None
    measurements_comparison: MeasurementComparison
    ai_analysis: dict[str, Any] | None = None
    data_source: str
    verified: bool = False
    disclaimer: str


class TrendPoint(BaseModel):
    date: str
    value: float
    unit: str | None
    study_id: int


class TrendsResponse(BaseModel):
    patient_id: int
    measurement_type: str
    trends: list[TrendPoint]


class FeatureRequest(BaseModel):
    study_id: int


class ExtractedFeature(BaseModel):
    feature_name: str = Field(min_length=1, max_length=255)
    category: str = Field(min_length=1, max_length=50)
    value: str = Field(min_length=1)
    confidence: float = Field(ge=0, le=1)


class FeatureResponse(BaseModel):
    study_id: int
    features: list[ExtractedFeature]
    feature_count: int
    data_source: str
    verified: bool = False
    disclaimer: str


def _rows(query: str, params: dict[str, Any]) -> list[dict[str, Any]]:
    """Use the configured SQLAlchemy pool, including the installed pg driver."""
    try:
        with get_engine().connect() as conn:
            return [dict(row) for row in conn.execute(text(query), params).mappings()]
    except SQLAlchemyError as exc:
        raise HTTPException(503, "Imaging measurements are unavailable.") from exc


async def _fetch_study_measurements(
    study_id: int, patient_id: int | None = None
) -> list[dict[str, Any]]:
    params = {"study_id": study_id}
    if patient_id is not None:
        params["patient_id"] = patient_id
    return await asyncio.to_thread(
        _rows,
        """
        SELECT im.measurement_type, im.target_lesion, im.value_numeric::double precision AS value_numeric,
               im.unit, im.source_type, im.measured_at::text AS measured_at,
               im.target_lesion_number, im.measurement_name, im.body_site, im.laterality,
               s.study_date::text AS study_date
        FROM clinical.imaging_measurements im
        JOIN clinical.imaging_studies s ON s.id = im.imaging_study_id
        WHERE im.imaging_study_id = :study_id AND im.source_type IS DISTINCT FROM 'ai_extraction'
        """
        # Do not silently discard a missing target value during comparison.
        + (
            " AND s.patient_id = :patient_id"
            if patient_id is not None
            else " AND im.value_numeric IS NOT NULL"
        )
        + " ORDER BY im.measured_at ASC NULLS FIRST, im.id",
        params,
    )


async def _fetch_patient_trends(
    patient_id: int,
    measurement_type: str | None = None,
) -> list[dict[str, Any]]:
    query = """
        SELECT im.value_numeric::double precision AS value, im.unit, im.measurement_type,
               ist.id AS study_id, COALESCE(im.measured_at, ist.study_date::timestamp)::text AS date
        FROM clinical.imaging_measurements im
        JOIN clinical.imaging_studies ist ON ist.id = im.imaging_study_id
        WHERE ist.patient_id = :patient_id AND im.value_numeric IS NOT NULL
          AND im.source_type IS DISTINCT FROM 'ai_extraction'
          AND (im.measured_at IS NOT NULL OR ist.study_date IS NOT NULL)
    """
    params: dict[str, Any] = {"patient_id": patient_id}
    if measurement_type:
        query += " AND im.measurement_type = :measurement_type"
        params["measurement_type"] = measurement_type
    query += " ORDER BY COALESCE(im.measured_at, ist.study_date::timestamp), im.id"
    return await asyncio.to_thread(_rows, query, params)


# ── Endpoints ────────────────────────────────────────────────────────────────


@router.post("/imaging/segment", response_model=SegmentResponse)
async def segment_study(request: SegmentRequest) -> SegmentResponse:
    """Run segmentation on an imaging study.

    Returns detected structures with approximate volumes for the specified body site.
    Uses AI reasoning for clinical interpretation.
    """
    result = await run_segmentation(
        study_id=request.study_id,
        body_site=request.body_site,
        algorithm=request.algorithm,
    )

    return SegmentResponse(
        segmentation_id=result["segmentation_id"],
        study_id=result["study_id"],
        body_site=result["body_site"],
        algorithm=result["algorithm"],
        structures=[StructureResult(**s) for s in result["structures"]],
        structure_count=result["structure_count"],
        ai_analysis=result.get("ai_analysis"),
        ai_status=result.get("ai_status", "ok"),
        data_source=result.get("data_source", "mock_model"),
        verified=False,
        disclaimer=SEGMENTATION_DISCLAIMER,
    )


@router.post("/imaging/volume", response_model=VolumeResponse)
async def compute_volume_endpoint(request: VolumeRequest) -> VolumeResponse:
    """Compute volumetric measurements for a study.

    Pulls existing measurements from the database and computes derived metrics.
    """
    measurements = await _fetch_study_measurements(request.study_id)

    result = await compute_volume(
        study_id=request.study_id,
        measurement_type=request.measurement_type,
        measurements=measurements,
    )

    if result["volume_cm3"] is None and result["longest_diameter_mm"] is None:
        reason = result.get("interpretation", "")
        if not reason.startswith("No values reported."):
            reason = "No compatible recorded measurements are available for this study."
        raise HTTPException(422, reason)
    return VolumeResponse(
        **result,
        data_source="computed_from_measurements",
        verified=False,
        disclaimer=VOLUME_DISCLAIMER,
    )


@router.post("/imaging/response", response_model=ResponseResult)
async def response_assessment(request: ResponseRequest) -> ResponseResult:
    """Compare recorded baseline target diameters for research.

    The limited RECIST comparison omits nadir and new and non-target lesions.
    Unsupported criteria yield NE. No model interpretation is generated.
    """
    if request.baseline_study_id == request.current_study_id:
        raise HTTPException(422, "Choose two distinct studies for comparison.")
    baseline_measurements = await _fetch_study_measurements(
        request.baseline_study_id, request.patient_id
    )
    current_measurements = await _fetch_study_measurements(
        request.current_study_id, request.patient_id
    )
    if not baseline_measurements or not current_measurements:
        raise HTTPException(
            422, "Both studies need recorded measurements for this patient."
        )

    result = await assess_response(
        patient_id=request.patient_id,
        baseline_study_id=request.baseline_study_id,
        current_study_id=request.current_study_id,
        criteria=request.criteria,
        baseline_measurements=baseline_measurements,
        current_measurements=current_measurements,
    )

    return ResponseResult(
        patient_id=result["patient_id"],
        baseline_study_id=result["baseline_study_id"],
        current_study_id=result["current_study_id"],
        criteria=result["criteria"],
        response_category=result["response_category"],
        rationale=result["rationale"],
        percent_change=result["percent_change"],
        measurements_comparison=MeasurementComparison(
            **result["measurements_comparison"]
        ),
        ai_analysis=result.get("ai_analysis"),
        data_source="rule_based",
        verified=False,
        disclaimer=RESPONSE_DISCLAIMER,
    )


@router.get("/imaging/trends/{patient_id}", response_model=TrendsResponse)
async def get_trends(
    patient_id: int,
    measurement_type: str | None = Query(
        default=None, description="Filter by measurement type"
    ),
) -> TrendsResponse:
    """Get longitudinal measurement trends for a patient.

    Returns chronologically sorted measurements across all imaging studies.
    """
    trends_data = await _fetch_patient_trends(patient_id, measurement_type)

    trends = [
        TrendPoint(
            date=t["date"],
            value=t["value"],
            unit=t["unit"],
            study_id=t["study_id"],
        )
        for t in trends_data
    ]

    return TrendsResponse(
        patient_id=patient_id,
        measurement_type=measurement_type or "all",
        trends=trends,
    )


FEATURE_EXTRACTION_PROMPT = """You are a radiology AI assistant extracting imaging features from a study.

Study ID: {study_id}
Available measurements: {measurements}

Summarize only the supplied measurements. No image data is available.
Do not infer morphological or visual characteristics, diagnoses, or treatments.
If no feature is supported, return an empty features array. Respond in JSON format:
{{
  "features": [
    {{
      "feature_name": "descriptive name",
      "category": "morphology|density|enhancement|other",
      "value": "description or value",
      "confidence": 0.0 to 1.0
    }}
  ]
}}
"""


@router.post("/imaging/extract-features", response_model=FeatureResponse)
async def extract_features(request: FeatureRequest) -> FeatureResponse:
    """Extract imaging features from a study using NLP/AI analysis.

    Combines measurement data with AI reasoning to identify clinically
    relevant imaging features.
    """
    measurements = await _fetch_study_measurements(request.study_id)

    if not measurements:
        raise HTTPException(422, "Record a measurement before requesting features.")
    features: list[ExtractedFeature] = []

    try:
        prompt = FEATURE_EXTRACTION_PROMPT.format(
            study_id=request.study_id,
            measurements=json.dumps(measurements[-20:]),
        )
        async with httpx.AsyncClient(timeout=settings.ollama_timeout) as client:
            response = await client.post(
                f"{settings.ollama_base_url}/api/generate",
                json={
                    "model": settings.ollama_model,
                    "prompt": prompt,
                    "stream": False,
                    "format": "json",
                },
            )
            response.raise_for_status()
            result = response.json()
            parsed = json.loads(result.get("response", "{}"))

            for f in parsed.get("features", []):
                features.append(
                    ExtractedFeature(
                        feature_name=f.get("feature_name") or "",
                        category=f.get("category", "other"),
                        value=f.get("value", ""),
                        confidence=float(f.get("confidence", 0.0)),
                    )
                )
    except (httpx.HTTPError, TypeError, ValueError, AttributeError) as exc:
        raise HTTPException(503, "Feature extraction is unavailable.") from exc

    if not features:
        raise HTTPException(422, "No imaging features were extracted.")

    return FeatureResponse(
        study_id=request.study_id,
        features=features,
        feature_count=len(features),
        data_source="ai_generated",
        verified=False,
        disclaimer=FEATURE_DISCLAIMER,
    )
