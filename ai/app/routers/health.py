import asyncio
from typing import Any

from fastapi import APIRouter

from app.config import active_model
from app.services import gemini
from app.services.ollama_client import check_ollama_health

router = APIRouter()


@router.get("/health")
async def health_check() -> dict[str, Any]:
    if gemini.enabled():
        provider = "gemini"
        # Reports the setup only. A probe would spend the daily allowance.
        status = "ok"
    else:
        provider = "ollama"
        status = await check_ollama_health()
    return {
        "status": "ok",
        "service": "aurora-ai",
        "version": "2.0.0",
        "llm": {
            "provider": provider,
            "model": active_model(),
            "status": status,
        },
    }


@router.get("/usage")
async def usage() -> dict[str, Any]:
    """Today's model use against the daily limits. Needs the service token."""
    if not gemini.enabled():
        return {"provider": None}
    return {
        "provider": "gemini",
        "model": active_model(),
        **await asyncio.to_thread(gemini.usage_today),
    }
