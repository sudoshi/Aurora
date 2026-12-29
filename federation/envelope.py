"""
Signed message envelopes, replay protection, rate limiting and audit records
for relay-to-relay traffic.
"""

import base64
import hashlib
import json
import logging
import time
import uuid
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from config import settings
from crypto import sign_message, verify_signature

logger = logging.getLogger(__name__)
audit_logger = logging.getLogger("federation.audit")

MAX_CLOCK_SKEW_SECONDS = 120
RATE_WINDOW_SECONDS = 3600


class QueryEnvelope(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query_id: str = Field(min_length=16, max_length=64)
    query_type: str = Field(max_length=64)
    payload: dict[str, Any]
    source_institution_id: str = Field(min_length=1, max_length=255)
    target_institution_id: str = Field(min_length=1, max_length=255)
    max_results: int = Field(default=20, ge=1, le=100)
    issued_at: float = Field(allow_inf_nan=False)
    signature: str = Field(max_length=128)


def canonical_bytes(message: dict[str, Any]) -> bytes:
    """Serialize everything except the signature, deterministically."""
    unsigned = {k: v for k, v in message.items() if k != "signature"}
    return json.dumps(
        unsigned, sort_keys=True, separators=(",", ":"), allow_nan=False
    ).encode()


def load_signing_key() -> bytes:
    """Read the hex-encoded Ed25519 private key named by the configuration."""
    try:
        key = bytes.fromhex(
            Path(settings.signing_key_path).read_text(encoding="utf-8").strip()
        )
    except (OSError, ValueError):
        raise RuntimeError("federation signing key is unreadable") from None
    if len(key) != 32:
        raise RuntimeError("federation signing key must be 32 bytes")
    return key


def signed(message: dict[str, Any], key: bytes) -> dict[str, Any]:
    signature = base64.b64encode(sign_message(canonical_bytes(message), key)).decode()
    return {**message, "signature": signature}


def is_authentic(message: dict[str, Any], public_key_hex: str) -> bool:
    signature = message.get("signature")
    if not isinstance(signature, str) or not signature:
        return False
    try:
        return verify_signature(
            canonical_bytes(message),
            base64.b64decode(signature, validate=True),
            bytes.fromhex(public_key_hex),
        )
    except ValueError:
        return False


def build_query(
    payload: dict[str, Any], target_institution_id: str
) -> dict[str, Any]:
    """Address a query to one peer, so it cannot be forwarded to another."""
    return {
        **payload,
        "query_id": uuid.uuid4().hex,
        "target_institution_id": target_institution_id,
        "issued_at": time.time(),
    }


class RequestGuard:
    """Per-process replay and rate state. Run the relay with one worker."""

    def __init__(self) -> None:
        self._seen: dict[tuple[str, str], float] = {}
        self._recent: dict[str, deque[float]] = {}

    def is_fresh(self, source: str, query_id: str, issued_at: float) -> bool:
        """Accept each query ID once, and only close to its issue time."""
        now = time.time()
        if abs(now - issued_at) > MAX_CLOCK_SKEW_SECONDS:
            return False
        self._seen = {key: exp for key, exp in self._seen.items() if exp > now}
        key = (source, query_id)
        if key in self._seen:
            return False
        self._seen[key] = issued_at + 2 * MAX_CLOCK_SKEW_SECONDS
        return True

    def within_rate(self, source: str, limit: int) -> bool:
        now = time.monotonic()
        recent = self._recent.setdefault(source, deque())
        while recent and now - recent[0] > RATE_WINDOW_SECONDS:
            recent.popleft()
        if len(recent) >= limit:
            return False
        recent.append(now)
        return True


def audit(
    outcome: str,
    *,
    source: str = "",
    query_id: str = "",
    query_type: str = "",
    payload: dict[str, Any] | None = None,
    suppressed: bool | None = None,
) -> None:
    """Record a decision. Query content is stored only as a digest."""
    digest = ""
    if payload is not None:
        digest = hashlib.sha256(canonical_bytes(payload)).hexdigest()
    record = json.dumps(
        {
            "at": datetime.now(timezone.utc).isoformat(),
            "outcome": outcome,
            "source_institution_id": source,
            "query_id": query_id,
            "query_type": query_type,
            "payload_sha256": digest,
            "suppressed": suppressed,
        }
    )
    audit_logger.info(record)
    if settings.audit_log_path:
        with Path(settings.audit_log_path).open("a", encoding="utf-8") as handle:
            handle.write(record + "\n")
