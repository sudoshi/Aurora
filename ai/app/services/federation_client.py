"""Optional, aggregate-only queries through Aurora's local federation relay."""

import json
import logging
import math
import re
from typing import Annotated, Literal, Self

import httpx
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy import text

from app.config import settings
from app.db import get_session

logger = logging.getLogger(__name__)
CONDITION = (
    r"^(?:ICD10(?:CM)?:[A-Z][0-9][0-9A-Z](?:\.[0-9A-Z]{1,4})?|SNOMED:[0-9]{6,18})$"
)
GENE = r"^[A-Z][A-Z0-9-]{1,14}$"
Condition = Annotated[str, StringConstraints(pattern=CONDITION)]
Gene = Annotated[str, StringConstraints(pattern=GENE)]


class AgeRange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    min: int | None = Field(default=None, ge=0, le=90)
    max: int | None = Field(default=None, ge=0, le=90)

    @model_validator(mode="after")
    def ordered(self) -> Self:
        if self.min is not None and self.max is not None and self.min > self.max:
            raise ValueError("Minimum age exceeds maximum age")
        return self


class FederationFilters(BaseModel):
    """Only the coded fields that the snapshot exporter supports may leave."""

    model_config = ConfigDict(extra="forbid")
    age_range: AgeRange | None = None
    conditions: list[Condition] | None = Field(default=None, max_length=50)
    genomics: list[Gene] | None = Field(default=None, max_length=50)


class PeerAggregate(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, strict=True)
    institution_id: str = Field(min_length=1, max_length=128)
    institution_name: str = Field(min_length=1, max_length=256)
    suppressed: Literal[False]
    k_threshold: int = Field(ge=5)
    patient_count: int = Field(ge=5)
    embedding_model: str
    mean_similarity: float | None = Field(default=None, ge=-1, le=1)
    condition_counts: dict[str, int] = Field(default_factory=dict)
    age_band_counts: dict[str, int] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_cells(self) -> Self:
        for n in (
            self.patient_count,
            *self.condition_counts.values(),
            *self.age_band_counts.values(),
        ):
            if n < self.k_threshold or n > self.patient_count or n % self.k_threshold:
                raise ValueError("Unexpected aggregate size")
        if any(
            not re.fullmatch(CONDITION, code.upper()) for code in self.condition_counts
        ):
            raise ValueError("Unknown condition code")
        if any(
            not re.fullmatch(r"(?:[0-9]{1,2}-[0-9]{1,2}|90\+)", band)
            for band in self.age_band_counts
        ):
            raise ValueError("Unknown age band")
        return self


class RelayResponse(BaseModel):
    # Deliberately do not deserialize the deprecated individual 'results' field.
    aggregates: list[PeerAggregate]
    peers_queried: int = Field(ge=0)
    peers_responded: int = Field(ge=0)


class FederationResult(BaseModel):
    status: Literal[
        "disabled",
        "unavailable",
        "not_approved",
        "no_fingerprint",
        "no_peers",
        "partial",
        "ok",
    ]
    aggregates: list[PeerAggregate] = Field(default_factory=list)
    peers_queried: int = 0
    peers_responded: int = 0


def _fingerprint(patient_id: int) -> tuple[str, str | None, str | None] | None:
    with get_session() as session:
        row = session.execute(
            text("""
            SELECT p.source_type, pf.clinical_vector::text, pf.encoder_version
            FROM clinical.patients p
            LEFT JOIN clinical.patient_fingerprints pf
                ON pf.patient_id = p.id AND pf.clinical_available
            WHERE p.id = :pid
        """),
            {"pid": patient_id},
        ).fetchone()
    return (row[0], row[1], row[2]) if row else None


async def query_federation(
    patient_id: int,
    filters: FederationFilters | None = None,
    top_k: int = 20,
    timeout: float = 30.0,
) -> FederationResult:
    if not settings.federation_enabled:
        return FederationResult(status="disabled")
    token = settings.federation_local_api_token
    source = settings.federation_institution_id
    url = settings.federation_relay_url.rstrip("/")
    approved = {
        s.strip()
        for s in settings.federation_query_approved_sources.split(",")
        if s.strip()
    }
    if not (token and source and url and approved):
        return FederationResult(status="unavailable")

    try:
        row = _fingerprint(patient_id)
        if row is None or row[0] not in approved:
            return FederationResult(status="not_approved")
        if (
            not row[1]
            or not row[2]
            or not re.fullmatch(r"[A-Za-z0-9._-]{1,32}", row[2])
        ):
            return FederationResult(status="no_fingerprint")
        vector = json.loads(row[1])
        if (
            len(vector) != 256
            or not all(math.isfinite(x) for x in vector)
            or not any(vector)
        ):
            return FederationResult(status="no_fingerprint")

        model = "fingerprint:clinical:" + row[2]
        payload = {
            "embedding": vector,
            "embedding_model": model,
            "filters": filters.model_dump(exclude_none=True) if filters else {},
            "source_institution_id": source,
            "top_k": top_k,
        }
        async with httpx.AsyncClient(trust_env=False) as client:
            response = await client.post(
                url + "/federation/similarity",
                headers={"X-Federation-Token": token},
                json=payload,
                timeout=timeout,
            )
        response.raise_for_status()
        body = RelayResponse.model_validate(response.json())
        if not len(
            body.aggregates
        ) <= body.peers_responded <= body.peers_queried or any(
            a.embedding_model != model for a in body.aggregates
        ):
            return FederationResult(status="unavailable")
        result = FederationResult(status="ok", **body.model_dump())
        if not result.peers_queried:
            result.status = "no_peers"
        elif not result.peers_responded:
            result.status = "unavailable"
        elif result.peers_responded < result.peers_queried:
            result.status = "partial"
        return result
    except Exception as exc:
        # Preserve local results without logging vectors, HTTP bodies or patient IDs.
        logger.warning("Federation query unavailable (%s)", type(exc).__name__)
        return FederationResult(status="unavailable")
