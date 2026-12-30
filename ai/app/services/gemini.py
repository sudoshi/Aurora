"""Google Gemini transport for the synthetic beta.

Every model call in the service goes through here when a key is configured, so
the daily limits, the usage record and the error rules apply to all of them.
"""

import asyncio
import json
import logging
import time
from collections.abc import AsyncGenerator, Sequence
from contextvars import ContextVar
from typing import Any

import httpx
from sqlalchemy import text

from app.config import settings
from app.db import get_session

logger = logging.getLogger(__name__)

BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"
MAX_ATTEMPTS = 2
RETRY_STATUSES = frozenset({500, 502, 503, 504})

# Set for each request by the service middleware: (path, Aurora user id).
caller: ContextVar[tuple[str, int | None]] = ContextVar("caller", default=("", None))

_client: httpx.AsyncClient | None = None


class GeminiError(httpx.HTTPError):
    """A call that produced no usable text. The message is safe to show."""

    def __init__(self, message: str, reason: str) -> None:
        super().__init__(message)
        self.reason = reason


def enabled() -> bool:
    return bool(settings.gemini_api_key.get_secret_value())


def _http() -> httpx.AsyncClient:
    # One pooled client. A new one for each call repeats the TLS handshake.
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(
            timeout=httpx.Timeout(settings.gemini_timeout, connect=10),
            trust_env=False,
        )
    return _client


async def close() -> None:
    global _client
    if _client is not None:
        await _client.aclose()
        _client = None


# ── Usage and limits ─────────────────────────────────────────────────────────


def usage_today() -> dict[str, int]:
    """Calls and tokens since midnight UTC, with the limits that apply."""
    with get_session() as session:
        row = session.execute(
            text(
                "SELECT COUNT(*), COALESCE(SUM(tokens_in + tokens_out), 0) "
                "FROM app.ai_usage WHERE created_at >= "
                "(date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')"
            )
        ).one()
    return {
        "requests": int(row[0]),
        "tokens": int(row[1]),
        "request_limit": settings.gemini_daily_requests,
        "token_limit": settings.gemini_daily_tokens,
    }


def _record(status: str, usage: dict[str, Any], started: float) -> None:
    path, user_id = caller.get()
    try:
        with get_session() as session:
            session.execute(
                text(
                    "INSERT INTO app.ai_usage (user_id, feature, provider, model, "
                    "status, tokens_in, tokens_out, latency_ms) VALUES "
                    "((SELECT id FROM app.users WHERE id = :user_id), :feature, "
                    "'gemini', :model, :status, :tokens_in, :tokens_out, :latency)"
                ),
                {
                    "user_id": user_id,
                    "feature": path[:120],
                    "model": settings.gemini_model,
                    "status": status[:40],
                    "tokens_in": int(usage.get("promptTokenCount") or 0),
                    # Thinking is billed as output.
                    "tokens_out": int(usage.get("candidatesTokenCount") or 0)
                    + int(usage.get("thoughtsTokenCount") or 0),
                    "latency": round((time.monotonic() - started) * 1000),
                },
            )
    except Exception as exc:
        logger.error("AI usage was not recorded (%s)", type(exc).__name__)


async def _check_limit() -> None:
    try:
        used = await asyncio.to_thread(usage_today)
    except Exception as exc:
        # Without the record there is no way to keep to the limit.
        logger.error("AI usage could not be read (%s)", type(exc).__name__)
        raise GeminiError("The AI usage limit could not be checked.", "limit") from exc
    if (
        used["requests"] >= used["request_limit"]
        or used["tokens"] >= used["token_limit"]
    ):
        raise GeminiError("Today's AI usage limit has been reached.", "limit")


# ── Request and response shapes ──────────────────────────────────────────────


def _payload(
    messages: Sequence[dict[str, str]], system: str, json_mode: bool
) -> dict[str, Any]:
    body: dict[str, Any] = {
        "contents": [
            {
                "role": "model" if message["role"] == "assistant" else "user",
                "parts": [{"text": message["content"]}],
            }
            for message in messages
        ],
        "generationConfig": {
            "maxOutputTokens": settings.gemini_max_output_tokens,
            # People wait for these answers.
            "thinkingConfig": {"thinkingLevel": "low"},
            **({"responseMimeType": "application/json"} if json_mode else {}),
        },
    }
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    return body


def _read(data: dict[str, Any]) -> tuple[str, str | None]:
    """Visible text and the finish reason of one response or stream event."""
    candidates = data.get("candidates") or []
    if not candidates:
        return "", (data.get("promptFeedback") or {}).get("blockReason")
    parts = (candidates[0].get("content") or {}).get("parts") or []
    return (
        "".join(p.get("text", "") for p in parts if not p.get("thought")),
        candidates[0].get("finishReason"),
    )


def _headers() -> dict[str, str]:
    return {"x-goog-api-key": settings.gemini_api_key.get_secret_value()}


def _refused(status: int) -> GeminiError:
    if status == 429:
        return GeminiError("Google's usage limit for this key was reached.", "quota")
    return GeminiError("The AI provider refused the request.", f"http_{status}")


def _incomplete(reason: str | None) -> GeminiError:
    # Half an answer can read as a whole one, so it is never returned.
    return GeminiError("The AI provider sent no complete answer.", reason or "empty")


# ── Calls ────────────────────────────────────────────────────────────────────


async def generate(
    messages: Sequence[dict[str, str]], *, system: str = "", json_mode: bool = False
) -> str:
    """Return one complete answer, or raise GeminiError."""
    await _check_limit()
    url = f"{BASE_URL}/{settings.gemini_model}:generateContent"
    body = _payload(messages, system, json_mode)
    started = time.monotonic()
    status = "error"
    usage: dict[str, Any] = {}
    try:
        for attempt in range(1, MAX_ATTEMPTS + 1):
            try:
                response = await _http().post(url, json=body, headers=_headers())
            except httpx.TimeoutException as exc:
                status = "timeout"
                raise GeminiError("The AI provider took too long.", "timeout") from exc
            except httpx.HTTPError as exc:
                raise GeminiError(
                    "The AI provider could not be reached.", "unreachable"
                ) from exc
            if response.status_code not in RETRY_STATUSES or attempt == MAX_ATTEMPTS:
                break
            await asyncio.sleep(1)
        if response.status_code != 200:
            status = f"http_{response.status_code}"
            raise _refused(response.status_code)
        try:
            data = response.json()
        except ValueError as exc:
            raise _incomplete("invalid") from exc
        usage = data.get("usageMetadata") or {}
        answer, finish = _read(data)
        if finish != "STOP" or not answer.strip():
            status = (finish or "empty").lower()
            raise _incomplete(finish)
        status = "ok"
        return answer
    finally:
        await asyncio.to_thread(_record, status, usage, started)


async def stream(
    messages: Sequence[dict[str, str]], *, system: str = ""
) -> AsyncGenerator[str, None]:
    """Yield the answer as it is written. Raises GeminiError if it is cut short."""
    await _check_limit()
    url = f"{BASE_URL}/{settings.gemini_model}:streamGenerateContent"
    started = time.monotonic()
    status = "error"
    usage: dict[str, Any] = {}
    finish: str | None = None
    try:
        async with _http().stream(
            "POST",
            url,
            params={"alt": "sse"},
            json=_payload(messages, system, False),
            headers=_headers(),
        ) as response:
            if response.status_code != 200:
                status = f"http_{response.status_code}"
                raise _refused(response.status_code)
            async for line in response.aiter_lines():
                if not line.startswith("data:"):
                    continue
                event = json.loads(line[5:])
                usage = event.get("usageMetadata") or usage
                piece, reason = _read(event)
                finish = reason or finish
                if piece:
                    yield piece
        if finish != "STOP":
            status = (finish or "empty").lower()
            raise _incomplete(finish)
        status = "ok"
    except httpx.TimeoutException as exc:
        status = "timeout"
        raise GeminiError("The AI provider took too long.", "timeout") from exc
    except ValueError as exc:
        raise _incomplete("invalid") from exc
    except GeminiError:
        raise
    except httpx.HTTPError as exc:
        raise GeminiError(
            "The AI provider could not be reached.", "unreachable"
        ) from exc
    finally:
        await asyncio.to_thread(_record, status, usage, started)
