"""Decision support router — clinical intelligence endpoints for Abby."""

import logging

from fastapi import APIRouter

from app.models.decision_support import (
    AI_STATUS_DEGRADED,
    DrugInteractionRequest,
    DrugInteractionResponse,
    GenomicBriefingRequest,
    GenomicBriefingResponse,
    GuidelineCheckRequest,
    GuidelineCheckResponse,
    PrognosticScoreRequest,
    PrognosticScoreResponse,
    RareDiseaseMatchRequest,
    RareDiseaseMatchResponse,
    TrialMatchRequest,
    TrialMatchResponse,
    VariantInterpretRequest,
    VariantInterpretResponse,
)
from app.services.drug_interaction_checker import check_interactions
from app.services.genomic_briefing import generate_briefing
from app.services.guideline_checker import check_concordance
from app.services.prognostic_scorer import calculate_scores
from app.services.rare_disease_matcher import match_phenotype
from app.services.trial_matching import match_trials
from app.services.variant_interpreter import interpret_variant

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/decision-support", tags=["decision-support"])


@router.post("/trial-match", response_model=TrialMatchResponse)
async def trial_match_endpoint(request: TrialMatchRequest) -> TrialMatchResponse:
    """Find matching clinical trials for a patient profile."""
    try:
        suggestions = await match_trials(request)
        return TrialMatchResponse(
            patient_id=request.patient_id,
            suggestions=suggestions,
        )
    except Exception as exc:
        logger.error("Trial matching failed (%s)", type(exc).__name__)
        return TrialMatchResponse(
            patient_id=request.patient_id,
            suggestions=[],
            error=f"Trial matching service unavailable: {type(exc).__name__}",
            ai_status=AI_STATUS_DEGRADED,
        )


@router.post("/guidelines", response_model=GuidelineCheckResponse)
async def guideline_check_endpoint(
    request: GuidelineCheckRequest,
) -> GuidelineCheckResponse:
    """Check guideline concordance for a clinical recommendation."""
    try:
        result = await check_concordance(
            recommendation=request.recommendation,
            patient_context=request.patient_context,
            guideline=request.guideline,
        )
        return GuidelineCheckResponse(result=result)
    except Exception as exc:
        logger.error("Guideline check failed (%s)", type(exc).__name__)
        return GuidelineCheckResponse(
            error=f"Guideline checker service unavailable: {type(exc).__name__}",
            ai_status=AI_STATUS_DEGRADED,
        )


@router.post("/drug-interactions", response_model=DrugInteractionResponse)
async def drug_interaction_endpoint(
    request: DrugInteractionRequest,
) -> DrugInteractionResponse:
    """Check drug-drug interactions for a medication list."""
    try:
        interactions = await check_interactions(
            medications=request.medications,
            proposed_medication=request.proposed_medication,
        )
        return DrugInteractionResponse(interactions=interactions)
    except Exception as exc:
        logger.error("Drug interaction check failed (%s)", type(exc).__name__)
        return DrugInteractionResponse(
            interactions=[],
            error=f"Drug interaction service unavailable: {type(exc).__name__}",
            ai_status=AI_STATUS_DEGRADED,
        )


@router.post("/variant-interpret", response_model=VariantInterpretResponse)
async def variant_interpret_endpoint(
    request: VariantInterpretRequest,
) -> VariantInterpretResponse:
    """Interpret a genomic variant in clinical context."""
    try:
        interpretation = await interpret_variant(
            gene=request.gene,
            variant=request.variant,
            cancer_type=request.cancer_type,
        )
        return VariantInterpretResponse(interpretation=interpretation)
    except Exception as exc:
        logger.error("Variant interpretation failed (%s)", type(exc).__name__)
        return VariantInterpretResponse(
            error=f"Variant interpreter service unavailable: {type(exc).__name__}",
            ai_status=AI_STATUS_DEGRADED,
        )


@router.post("/prognosis", response_model=PrognosticScoreResponse)
async def prognosis_endpoint(
    request: PrognosticScoreRequest,
) -> PrognosticScoreResponse:
    """Calculate prognostic scores for a patient."""
    try:
        scores = await calculate_scores(request.patient_data)
        return PrognosticScoreResponse(scores=scores)
    except Exception as exc:
        logger.error("Prognostic scoring failed (%s)", type(exc).__name__)
        return PrognosticScoreResponse(
            scores=[],
            error=f"Prognostic scorer service unavailable: {type(exc).__name__}",
            ai_status=AI_STATUS_DEGRADED,
        )


@router.post("/rare-disease", response_model=RareDiseaseMatchResponse)
async def rare_disease_endpoint(
    request: RareDiseaseMatchRequest,
) -> RareDiseaseMatchResponse:
    """Match patient phenotype to possible rare diseases."""
    try:
        matches = await match_phenotype(
            symptoms=request.symptoms,
            patient_context=request.patient_context,
        )
        return RareDiseaseMatchResponse(matches=matches)
    except Exception as exc:
        logger.error("Rare disease matching failed (%s)", type(exc).__name__)
        return RareDiseaseMatchResponse(
            matches=[],
            error=f"Rare disease matcher service unavailable: {type(exc).__name__}",
            ai_status=AI_STATUS_DEGRADED,
        )


@router.post("/genomic-briefing", response_model=GenomicBriefingResponse)
async def genomic_briefing_endpoint(
    request: GenomicBriefingRequest,
) -> GenomicBriefingResponse:
    """Generate a clinical genomic briefing narrative for a patient."""
    try:
        return await generate_briefing(request)
    except Exception as exc:
        logger.error("Genomic briefing failed (%s)", type(exc).__name__)
        return GenomicBriefingResponse(
            error="Genomic briefing service unavailable.",
            ai_status=AI_STATUS_DEGRADED,
        )
