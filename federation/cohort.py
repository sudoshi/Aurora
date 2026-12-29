"""
Local cohort access and aggregate computation for inbound federated queries.

Only aggregates leave this module. Counts are floored to a multiple of k and
similarity is coarsened, because exact values let a peer isolate one patient by
differencing two almost identical queries.
"""

import json
import math
from collections import Counter
from collections.abc import Iterable
from pathlib import Path
from typing import Any, Protocol

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

# Configuration may raise the threshold but never lower it below this.
K_FLOOR = 5
SIMILARITY_STEP = 0.05
AGE_BAND_YEARS = 10
AGE_TOP_CODE = 90  # HIPAA Safe Harbor: ages 90+ are a single category
MAX_EMBEDDING_DIM = 4096


class CohortUnavailableError(RuntimeError):
    """The local cohort snapshot is missing or invalid."""


class QueryPayloadError(ValueError):
    """The query is well formed but cannot be run against this cohort."""


class AgeRange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    min: int | None = Field(default=None, ge=0, le=150)
    max: int | None = Field(default=None, ge=0, le=150)


class QueryFilters(BaseModel):
    """Same filter semantics as the AI service's similarity search."""

    # An ignored filter would silently answer a broader question than asked.
    model_config = ConfigDict(extra="forbid")

    age_range: AgeRange | None = None
    conditions: list[str] | None = Field(default=None, max_length=50)
    genomics: list[str] | None = Field(default=None, max_length=50)


class QueryPayload(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    embedding: list[float] | None = Field(
        default=None, min_length=1, max_length=MAX_EMBEDDING_DIM
    )
    embedding_model: str = Field(default="", max_length=128)
    filters: QueryFilters = Field(default_factory=QueryFilters)
    # Accepted for wire compatibility; aggregates cover every match.
    top_k: int | None = Field(default=None, ge=1)


class CohortPatient(BaseModel):
    # Rejecting unknown keys keeps identifiers (MRN, name, ...) out of snapshots.
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, frozen=True)

    embedding: list[float] = Field(min_length=1, max_length=MAX_EMBEDDING_DIM)
    age: int | None = Field(default=None, ge=0, le=150)
    conditions: list[str] = Field(default_factory=list)
    genomics: list[str] = Field(default_factory=list)


class CohortSnapshot(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    embedding_model: str = Field(min_length=1)
    patients: list[CohortPatient]

    @model_validator(mode="after")
    def _uniform_dimension(self) -> "CohortSnapshot":
        if len({len(p.embedding) for p in self.patients}) > 1:
            raise ValueError("all patient embeddings must have the same dimension")
        return self


class AggregateResult(BaseModel):
    """The only patient-derived structure that crosses the wire."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    suppressed: bool
    k_threshold: int = Field(ge=K_FLOOR)
    patient_count: int = Field(ge=0)
    embedding_model: str = ""
    mean_similarity: float | None = Field(default=None, ge=-1, le=1)
    condition_counts: dict[str, int] = Field(default_factory=dict)
    age_band_counts: dict[str, int] = Field(default_factory=dict)


class CohortProvider(Protocol):
    def load(self) -> CohortSnapshot: ...


class JsonCohortProvider:
    """Reads a de-identified snapshot file, re-reading when it changes."""

    def __init__(self, path: str) -> None:
        self._path = Path(path)
        self._version: tuple[int, int] | None = None
        self._snapshot: CohortSnapshot | None = None

    def load(self) -> CohortSnapshot:
        try:
            stat = self._path.stat()
            version = (stat.st_mtime_ns, stat.st_size)
            if self._snapshot is None or version != self._version:
                raw = json.loads(self._path.read_text(encoding="utf-8"))
                self._snapshot = CohortSnapshot.model_validate(raw)
                self._version = version
            return self._snapshot
        except ValidationError as exc:
            # str(exc) would echo patient values into the logs.
            raise CohortUnavailableError(
                f"cohort snapshot failed validation ({exc.error_count()} errors)"
            ) from None
        except (OSError, ValueError) as exc:
            raise CohortUnavailableError(
                f"cohort snapshot unreadable ({type(exc).__name__})"
            ) from None


def _normalize(terms: Iterable[str]) -> set[str]:
    return {t.strip().casefold() for t in terms if t.strip()}


def _matches(patient: CohortPatient, filters: QueryFilters) -> bool:
    if filters.age_range is not None:
        low, high = filters.age_range.min, filters.age_range.max
        if low is not None or high is not None:
            if patient.age is None:
                return False
            if low is not None and patient.age < low:
                return False
            if high is not None and patient.age > high:
                return False
    if filters.conditions and not (
        _normalize(filters.conditions) & _normalize(patient.conditions)
    ):
        return False
    if filters.genomics and not (
        _normalize(filters.genomics) & _normalize(patient.genomics)
    ):
        return False
    return True


def _cosine(a: list[float], b: list[float]) -> float:
    norm = math.hypot(*a) * math.hypot(*b)
    if norm == 0 or not math.isfinite(norm):
        return 0.0
    return max(-1.0, min(1.0, math.sumprod(a, b) / norm))


def _age_band(age: int) -> str:
    if age >= AGE_TOP_CODE:
        return f"{AGE_TOP_CODE}+"
    low = age // AGE_BAND_YEARS * AGE_BAND_YEARS
    return f"{low}-{low + AGE_BAND_YEARS - 1}"


def _safe_counts(counts: Counter[str], k: int) -> dict[str, int]:
    """Drop cells below k and floor the rest to a multiple of k."""
    return {
        label: count // k * k
        for label, count in sorted(counts.items())
        if count >= k
    }


def compute_aggregate(
    snapshot: CohortSnapshot,
    query_type: str,
    payload: QueryPayload,
    *,
    k: int,
    similarity_threshold: float,
) -> AggregateResult:
    """Run a query over the local cohort and return a disclosure-safe aggregate."""
    k = max(k, K_FLOOR)
    matched = [p for p in snapshot.patients if _matches(p, payload.filters)]
    scores: list[float] = []

    if query_type == "similarity":
        embedding = payload.embedding
        if embedding is None:
            raise QueryPayloadError("similarity queries require an embedding")
        # Fingerprint vectors share one dimension, so a clinical query against a
        # genomic cohort would score without error and mean nothing.
        if payload.embedding_model != snapshot.embedding_model:
            raise QueryPayloadError("embedding_model does not match this cohort")
        if snapshot.patients and len(embedding) != len(snapshot.patients[0].embedding):
            raise QueryPayloadError("embedding dimension does not match this cohort")
        if not any(embedding):
            raise QueryPayloadError("embedding must not be all zeros")
        scored = [(p, _cosine(embedding, p.embedding)) for p in matched]
        kept = [(p, s) for p, s in scored if s >= similarity_threshold]
        matched = [p for p, _ in kept]
        scores = [s for _, s in kept]
    elif query_type != "aggregate_stats":
        raise QueryPayloadError("unsupported query type")

    if len(matched) < k:
        # Zero matches and a few matches must look identical to the peer.
        return AggregateResult(suppressed=True, k_threshold=k, patient_count=0)

    mean = None
    if scores:
        steps = round(sum(scores) / len(scores) / SIMILARITY_STEP)
        mean = round(steps * SIMILARITY_STEP, 2)

    conditions = Counter(c for p in matched for c in _normalize(p.conditions))
    ages = Counter(_age_band(p.age) for p in matched if p.age is not None)
    return AggregateResult(
        suppressed=False,
        k_threshold=k,
        patient_count=len(matched) // k * k,
        embedding_model=snapshot.embedding_model,
        mean_similarity=mean,
        condition_counts=_safe_counts(conditions, k),
        age_band_counts=_safe_counts(ages, k),
    )


def parse_payload(raw: Any) -> QueryPayload:
    try:
        return QueryPayload.model_validate(raw)
    except ValidationError as exc:
        fields = sorted({".".join(map(str, e["loc"][:2])) for e in exc.errors()})
        raise QueryPayloadError(f"invalid payload fields: {fields[:10]}") from None
