"""Genomic briefing service — synthesizes a narrative from variant + therapy data."""

import logging
from datetime import datetime, timezone

from app.models.decision_support import (
    AI_STATUS_DEGRADED,
    AI_STATUS_OK,
    GenomicBriefingRequest,
    GenomicBriefingResponse,
)
from app.services.llm_utils import call_ollama_json

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = (
    "Summarize only the supplied research records in three to five sentences. "
    "Describe sources, labels and uncertainty accurately. Classification alone "
    "does not establish actionability. Do not infer diagnoses, treatment, "
    "evidence levels, clinical benefit, negative tests or missing values."
)


async def generate_briefing(request: GenomicBriefingRequest) -> GenomicBriefingResponse:
    """Generate a narrative genomic briefing from structured data."""
    actionable = [
        v
        for v in request.variants
        if v.classification
        in ("pathogenic", "likely_pathogenic", "pathogenic/likely_pathogenic")
    ]

    if not actionable:
        return GenomicBriefingResponse(
            briefing=(
                "No pathogenic or likely pathogenic labels were supplied. "
                "Unclassified and unreported records cannot be interpreted as negative results."
            ),
            generated_at=datetime.now(timezone.utc).isoformat(),
            variant_count=request.total_variant_count,
            actionable_count=0,
        )

    # Build structured context for the LLM
    variant_lines = []
    for v in actionable:
        therapies = ", ".join(v.therapies) if v.therapies else "none supplied"
        variant_lines.append(
            f"- {v.gene} {v.variant} ({v.classification}, "
            f"{v.evidence_level or 'unreported evidence level'}): therapies: {therapies}"
        )

    drug_lines = []
    for d in request.drug_exposures:
        period = f"{d.start_date or '?'} to {d.end_date or 'present'}"
        drug_lines.append(f"- {d.drug_name} ({period})")

    interaction_lines = []
    for i in request.interactions:
        interaction_lines.append(
            f"- {i.gene} + {i.drug}: {i.relationship} ({i.evidence_level})"
            f" — {i.mechanism or 'mechanism unknown'}"
        )

    prompt = (
        "Summarize the supplied recorded classifications for research.\n\n"
        f"Total variants: {request.total_variant_count}\n"
        f"Recorded P/LP variants: {len(actionable)}\n\n"
        "RECORDED CLASSIFICATIONS:\n"
        + "\n".join(variant_lines)
        + "\n\nCURRENT/RECENT DRUG EXPOSURES:\n"
        + ("\n".join(drug_lines) if drug_lines else "None recorded")
        + "\n\nGENE-DRUG INTERACTIONS:\n"
        + ("\n".join(interaction_lines) if interaction_lines else "None supplied")
        + '\n\nRespond in JSON:\n{"briefing": "your 3-5 sentence clinical narrative here"}'
    )

    ai_status = AI_STATUS_OK
    try:
        data = await call_ollama_json(prompt, system=SYSTEM_PROMPT)
        narrative = data.get("briefing")
        if not isinstance(narrative, str) or not narrative.strip():
            raise ValueError("Missing briefing text")
        briefing_text = narrative.strip()
    except Exception as exc:
        logger.error("Genomic briefing generation failed (%s)", type(exc).__name__)
        briefing_text = (
            "Briefing generation failed. Review the recorded classifications directly."
        )
        ai_status = AI_STATUS_DEGRADED

    return GenomicBriefingResponse(
        briefing=briefing_text,
        generated_at=datetime.now(timezone.utc).isoformat(),
        variant_count=request.total_variant_count,
        actionable_count=len(actionable),
        ai_status=ai_status,
    )
