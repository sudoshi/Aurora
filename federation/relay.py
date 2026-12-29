"""
Federation relay -- routes queries between Aurora instances.
Signed messages and aggregate suppression. A separate proxy must enforce mTLS.
"""

import asyncio
import logging
import secrets
import time
from contextlib import asynccontextmanager
from typing import Any

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from pydantic import BaseModel, Field, ValidationError

from cohort import (
    K_FLOOR,
    AggregateResult,
    CohortUnavailableError,
    JsonCohortProvider,
    QueryPayloadError,
    compute_aggregate,
    parse_payload,
)
from config import settings
from crypto import hash_patient_id
from envelope import (
    QueryEnvelope,
    RequestGuard,
    audit,
    build_query,
    is_authentic,
    load_signing_key,
    signed,
)
from registry import FederationRegistry, PeerInstitution

logger = logging.getLogger(__name__)


# ── Request/Response models ──────────────────────────────────────────────────


class FederationQueryRequest(BaseModel):
    query_type: str = Field(
        ...,
        description="Type of query: 'similarity' or 'aggregate_stats'",
    )
    payload: dict[str, Any] = Field(
        ...,
        description="Query payload — embedding vector for similarity, params for aggregate",
    )
    source_institution_id: str = Field(
        ...,
        description="ID of the institution originating the query",
    )
    max_results: int = Field(
        default=20,
        ge=1,
        le=100,
        description="Maximum results per peer",
    )
    signature: str = Field(
        default="",
        description="Base64-encoded Ed25519 signature of the payload",
    )


class FederationResponsePayload(BaseModel):
    institution_id: str
    query_id: str = ""
    results: list[dict[str, Any]] = []
    patient_count: int = 0
    aggregate: AggregateResult | None = None
    signature: str = ""


class SimilarityQueryRequest(BaseModel):
    embedding: list[float] = Field(
        ...,
        description="Embedding vector for similarity search",
    )
    embedding_model: str = Field(
        ...,
        min_length=1,
        max_length=128,
        description="Model that produced the embedding, e.g. 'fingerprint:clinical:v1.0'",
    )
    filters: dict[str, Any] = Field(
        default_factory=dict,
        description="Optional filters (age_range, conditions, genomics)",
    )
    source_institution_id: str = Field(
        ...,
        description="ID of the institution originating the query",
    )
    top_k: int = Field(
        default=20,
        ge=1,
        le=100,
        description="Number of results per peer",
    )
    signature: str = Field(
        default="",
        description="Base64-encoded Ed25519 signature of the request",
    )


class FederatedResult(BaseModel):
    hashed_patient_id: str
    institution_id: str
    institution_name: str
    similarity_score: float
    domain_scores: dict[str, float] = {}
    aggregate_info: dict[str, Any] = {}


class InstitutionAggregate(AggregateResult):
    institution_id: str
    institution_name: str


class SimilarityResponse(BaseModel):
    results: list[FederatedResult]
    aggregates: list[InstitutionAggregate] = []
    total_results: int
    peers_queried: int
    peers_responded: int
    query_time_ms: float


class PeerRegistrationRequest(BaseModel):
    id: str = Field(..., description="Unique institution identifier")
    name: str = Field(..., description="Institution display name")
    endpoint_url: str = Field(..., description="Base URL of the peer Aurora instance")
    public_key: str = Field(..., description="Hex-encoded Ed25519 public key")
    capabilities: list[str] = Field(
        default=["similarity", "aggregate_stats"],
        description="Supported query types",
    )
    allowed_inbound: list[str] = Field(
        default_factory=list,
        description="Query types this peer may run against local data",
    )


class PeerResponse(BaseModel):
    id: str
    name: str
    endpoint_url: str
    status: str
    registered_at: str
    last_seen_at: str
    capabilities: list[str]
    allowed_inbound: list[str] = []


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    peers_active: int
    peers_total: int
    uptime_seconds: float


# ── Application ──────────────────────────────────────────────────────────────

_start_time: float = 0.0
_registry: FederationRegistry | None = None
_guard = RequestGuard()
_cohort: JsonCohortProvider | None = None


def get_registry() -> FederationRegistry:
    """Return the global registry instance."""
    global _registry
    if _registry is None:
        _registry = FederationRegistry()
    return _registry


def get_cohort() -> JsonCohortProvider:
    """Return the cohort provider for the configured snapshot."""
    global _cohort
    if _cohort is None:
        _cohort = JsonCohortProvider(settings.local_cohort_path)
    return _cohort


def _validate_configuration() -> None:
    """Refuse to start half-configured rather than fail open at query time."""
    if not (settings.signing_key_path or settings.respond_enabled):
        return
    required = ["institution_id", "signing_key_path", "local_api_token"]
    if settings.respond_enabled:
        required.append("local_cohort_path")
    missing = [f"FEDERATION_{n.upper()}" for n in required if not getattr(settings, n)]
    if missing:
        raise RuntimeError(f"Federation configuration incomplete: {missing}")
    load_signing_key()
    if settings.respond_enabled:
        if settings.min_k_anonymity < K_FLOOR:
            raise RuntimeError(f"FEDERATION_MIN_K_ANONYMITY must be >= {K_FLOOR}")
        get_cohort().load()


async def require_local_caller(
    x_federation_token: str = Header(default=""),
) -> None:
    """Restrict endpoints that spend this instance's identity or edit its peers.

    Without this, anyone reaching the port could register their own key and
    then query local data as a trusted peer.
    """
    if not (settings.signing_key_path or settings.respond_enabled):
        return
    if not settings.local_api_token or not secrets.compare_digest(
        x_federation_token.encode(), settings.local_api_token.encode()
    ):
        raise HTTPException(status_code=401, detail="Invalid federation token")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize the federation relay on startup."""
    global _start_time, _registry
    _start_time = time.monotonic()
    _validate_configuration()
    _registry = FederationRegistry()
    logger.info(
        "Federation relay started with %d registered peers",
        _registry.peer_count,
    )
    yield
    logger.info("Federation relay shutting down")


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="Aurora Federation Relay — routes queries between Aurora instances",
    lifespan=lifespan,
)


# ── Helper functions ─────────────────────────────────────────────────────────


def _validate_query_type(query_type: str) -> None:
    """Raise HTTPException if query_type is not allowed."""
    if query_type not in settings.allowed_query_types:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Query type '{query_type}' not allowed. "
                f"Allowed: {settings.allowed_query_types}"
            ),
        )


def _validate_source_institution(source_id: str) -> None:
    """Validate the query comes from this institution, or a registered one.

    A relay with a configured identity signs outbound queries as itself, so it
    must not relay on behalf of anyone else.
    """
    if settings.institution_id:
        if source_id != settings.institution_id:
            raise HTTPException(
                status_code=403,
                detail="Queries may only originate from this relay's own institution",
            )
        return
    registry = get_registry()
    peer = registry.get_peer(source_id)
    if peer is None:
        raise HTTPException(
            status_code=403,
            detail=f"Institution '{source_id}' is not registered",
        )
    if peer.status != "active":
        raise HTTPException(
            status_code=403,
            detail=f"Institution '{source_id}' status is '{peer.status}', not active",
        )
    registry.update_last_seen(source_id)


def _enforce_k_anonymity(
    results: list[dict[str, Any]], institution_id: str
) -> list[dict[str, Any]]:
    """Suppress results that don't meet k-anonymity threshold.

    If fewer than min_k_anonymity patients are in the result set from
    an institution, the results are suppressed entirely to prevent
    re-identification.
    """
    if len(results) < settings.min_k_anonymity:
        logger.info(
            "Suppressing %d results from %s (below k-anonymity threshold of %d)",
            len(results),
            institution_id,
            settings.min_k_anonymity,
        )
        return []
    return results


def _deidentify_results(
    results: list[dict[str, Any]], institution_id: str
) -> list[dict[str, Any]]:
    """De-identify results by hashing patient IDs and stripping PHI."""
    deidentified = []
    for result in results:
        clean = {
            "hashed_patient_id": hash_patient_id(
                result.get("patient_id", 0), institution_id
            ),
            "similarity_score": result.get("similarity_score", 0.0),
            "domain_scores": result.get("domain_scores", {}),
            "aggregate_info": {
                k: v
                for k, v in result.items()
                if k
                not in (
                    "patient_id",
                    "similarity_score",
                    "domain_scores",
                    "name",
                    "date_of_birth",
                    "mrn",
                    "ssn",
                    "address",
                    "phone",
                    "email",
                )
            },
        }
        deidentified.append(clean)
    return deidentified


def _accept_response(
    peer: PeerInstitution, query: dict[str, Any], body: Any
) -> dict[str, Any] | None:
    """Return a peer's response only if it is signed, bound to our query and safe."""
    if not isinstance(body, dict) or not is_authentic(body, peer.public_key):
        logger.warning("Peer %s response rejected: bad signature", peer.id)
        return None
    try:
        parsed = FederationResponsePayload.model_validate(body)
    except ValidationError:
        logger.warning("Peer %s response rejected: malformed", peer.id)
        return None
    if parsed.institution_id != peer.id or parsed.query_id != query["query_id"]:
        logger.warning("Peer %s response rejected: wrong query or sender", peer.id)
        return None
    return parsed.model_dump()


def _collect_aggregates(
    peer_results: list[tuple[PeerInstitution, dict[str, Any] | None]],
) -> list[InstitutionAggregate]:
    """Label each peer's aggregate, dropping any below our own k threshold."""
    collected = []
    for peer, result in peer_results:
        aggregate = (result or {}).get("aggregate")
        if not aggregate or aggregate["suppressed"]:
            continue
        cells = [
            aggregate["patient_count"],
            *aggregate["condition_counts"].values(),
            *aggregate["age_band_counts"].values(),
        ]
        if min(cells) < settings.min_k_anonymity:
            logger.warning("Dropping aggregate from %s: cell below k", peer.id)
            continue
        collected.append(
            InstitutionAggregate(
                **aggregate, institution_id=peer.id, institution_name=peer.name
            )
        )
    return collected


async def _fan_out_query(
    peers: list[PeerInstitution],
    path: str,
    payload: dict[str, Any],
    timeout: int,
) -> list[tuple[PeerInstitution, dict[str, Any] | None]]:
    """Send a query to multiple peers concurrently, returning results."""
    results: list[tuple[PeerInstitution, dict[str, Any] | None]] = []
    signing_key = load_signing_key() if settings.signing_key_path else None

    async def _query_peer(
        client: httpx.AsyncClient, peer: PeerInstitution
    ) -> tuple[PeerInstitution, dict[str, Any] | None]:
        url = f"{peer.endpoint_url.rstrip('/')}{path}"
        query = build_query(payload, peer.id)
        if signing_key is not None:
            query = signed(query, signing_key)
        try:
            resp = await client.post(url, json=query, timeout=timeout)
            if resp.status_code == 200:
                return peer, _accept_response(peer, query, resp.json())
            logger.warning(
                "Peer %s returned status %d: %s",
                peer.id,
                resp.status_code,
                resp.text[:200],
            )
            return peer, None
        except httpx.TimeoutException:
            logger.warning("Peer %s timed out after %ds", peer.id, timeout)
            return peer, None
        except Exception as exc:
            logger.warning("Peer %s query failed: %s", peer.id, exc)
            return peer, None

    async with httpx.AsyncClient() as client:
        tasks = [_query_peer(client, peer) for peer in peers]
        results = await asyncio.gather(*tasks)

    return list(results)


# ── Endpoints ────────────────────────────────────────────────────────────────


@app.get("/federation/health", response_model=HealthResponse)
async def health_check() -> HealthResponse:
    """Return federation relay health status."""
    registry = get_registry()
    active_peers = registry.get_active_peers()
    return HealthResponse(
        status="healthy",
        service=settings.app_name,
        version="1.0.0",
        peers_active=len(active_peers),
        peers_total=registry.peer_count,
        uptime_seconds=round(time.monotonic() - _start_time, 2),
    )


@app.post("/federation/query", dependencies=[Depends(require_local_caller)])
async def federation_query(request: FederationQueryRequest) -> dict[str, Any]:
    """Receive a query, fan out to peers, merge and return results.

    The source institution must be registered and active. The query is
    forwarded to all active peers (except the source), results are
    de-identified, k-anonymity is enforced, and merged results returned.
    """
    _validate_query_type(request.query_type)
    _validate_source_institution(request.source_institution_id)

    registry = get_registry()
    active_peers = [
        p
        for p in registry.get_active_peers()
        if p.id != request.source_institution_id
    ]

    # Limit fan-out
    peers_to_query = active_peers[: settings.max_query_fan_out]

    start_ms = time.monotonic()
    peer_results = await _fan_out_query(
        peers_to_query,
        "/federation/respond",
        {
            "query_type": request.query_type,
            "payload": request.payload,
            "source_institution_id": request.source_institution_id,
            "max_results": min(request.max_results, settings.max_results_per_peer),
        },
        timeout=settings.relay_timeout,
    )
    elapsed_ms = (time.monotonic() - start_ms) * 1000

    # Merge results
    merged: list[dict[str, Any]] = []
    peers_responded = 0
    for peer, result in peer_results:
        if result is None:
            continue
        peers_responded += 1
        raw_results = result.get("results", [])
        deidentified = _deidentify_results(raw_results, peer.id)
        filtered = _enforce_k_anonymity(deidentified, peer.id)
        merged.extend(filtered)

    # Sort by similarity score descending and limit
    merged.sort(key=lambda r: r.get("similarity_score", 0.0), reverse=True)
    merged = merged[: request.max_results]

    return {
        "results": merged,
        "aggregates": [a.model_dump() for a in _collect_aggregates(peer_results)],
        "total_results": len(merged),
        "peers_queried": len(peers_to_query),
        "peers_responded": peers_responded,
        "query_time_ms": round(elapsed_ms, 2),
    }


async def _authenticate_query(
    request: Request,
) -> tuple[QueryEnvelope, PeerInstitution]:
    """Authenticate a peer's signed envelope, or raise without saying why."""
    try:
        body = await request.json()
        envelope = QueryEnvelope.model_validate(body)
    except (ValueError, RecursionError):
        audit("malformed")
        raise HTTPException(status_code=422, detail="Malformed query") from None

    peer = get_registry().get_peer(envelope.source_institution_id)
    if (
        peer is None
        or peer.status != "active"
        or envelope.target_institution_id != settings.institution_id
        or not is_authentic(body, peer.public_key)
        or not _guard.is_fresh(peer.id, envelope.query_id, envelope.issued_at)
    ):
        audit(
            "unauthenticated",
            source=envelope.source_institution_id,
            query_id=envelope.query_id,
        )
        raise HTTPException(status_code=401, detail="Query not authenticated")
    return envelope, peer


@app.post("/federation/respond")
async def federation_respond(request: Request) -> dict[str, Any]:
    """Answer an authenticated peer with an aggregate over the local cohort.

    Off unless FEDERATION_RESPOND_ENABLED is set. Each peer must also be granted
    the query type through allowed_inbound. No patient-level rows are returned.
    """
    if not settings.respond_enabled:
        raise HTTPException(status_code=403, detail="Federated responses are disabled")

    envelope, peer = await _authenticate_query(request)

    def refuse(status_code: int, outcome: str, detail: str) -> HTTPException:
        audit(
            outcome,
            source=peer.id,
            query_id=envelope.query_id,
            query_type=envelope.query_type,
            payload=envelope.payload,
        )
        return HTTPException(status_code=status_code, detail=detail)

    if (
        envelope.query_type not in settings.allowed_query_types
        or envelope.query_type not in peer.allowed_inbound
    ):
        raise refuse(403, "policy_denied", "Query type not permitted for this peer")
    if not _guard.within_rate(peer.id, settings.respond_rate_limit_per_hour):
        raise refuse(429, "rate_limited", "Query rate limit exceeded")

    try:
        aggregate = compute_aggregate(
            get_cohort().load(),
            envelope.query_type,
            parse_payload(envelope.payload),
            k=settings.min_k_anonymity,
            similarity_threshold=settings.respond_similarity_threshold,
        )
        signing_key = load_signing_key()
    except QueryPayloadError as exc:
        raise refuse(422, "invalid_payload", str(exc)) from exc
    except (CohortUnavailableError, RuntimeError) as exc:
        logger.error("Cannot answer federated query: %s", exc)
        raise refuse(503, "unavailable", "Local cohort unavailable") from exc

    # Audited before release: if the record cannot be written, nothing is sent.
    audit(
        "answered",
        source=peer.id,
        query_id=envelope.query_id,
        query_type=envelope.query_type,
        payload=envelope.payload,
        suppressed=aggregate.suppressed,
    )
    get_registry().update_last_seen(peer.id)
    response = FederationResponsePayload(
        institution_id=settings.institution_id,
        query_id=envelope.query_id,
        patient_count=aggregate.patient_count,
        aggregate=aggregate,
    )
    return signed(response.model_dump(exclude={"signature"}), signing_key)


@app.post(
    "/federation/similarity",
    response_model=SimilarityResponse,
    dependencies=[Depends(require_local_caller)],
)
async def federated_similarity(request: SimilarityQueryRequest) -> SimilarityResponse:
    """Federated 'Patients Like This' similarity search.

    Takes an embedding vector and optional filters, fans out similarity
    queries to all active peers, each peer returns their top-N de-identified
    similar patients (no PHI, just aggregate scores), relay merges and
    re-ranks, and returns unified results with institution labels.
    """
    _validate_source_institution(request.source_institution_id)

    registry = get_registry()
    active_peers = [
        p
        for p in registry.get_active_peers()
        if p.id != request.source_institution_id
    ]

    # Filter to peers that support similarity
    similarity_peers = [
        p for p in active_peers if "similarity" in p.capabilities
    ]
    peers_to_query = similarity_peers[: settings.max_query_fan_out]

    start_ms = time.monotonic()
    peer_results = await _fan_out_query(
        peers_to_query,
        "/federation/respond",
        {
            "query_type": "similarity",
            "payload": {
                "embedding": request.embedding,
                "embedding_model": request.embedding_model,
                "filters": request.filters,
                "top_k": min(request.top_k, settings.max_results_per_peer),
            },
            "source_institution_id": request.source_institution_id,
            "max_results": min(request.top_k, settings.max_results_per_peer),
        },
        timeout=settings.relay_timeout,
    )
    elapsed_ms = (time.monotonic() - start_ms) * 1000

    # Merge and de-identify
    federated_results: list[FederatedResult] = []
    peers_responded = 0

    for peer, result in peer_results:
        if result is None:
            continue
        peers_responded += 1
        raw_results = result.get("results", [])

        # Enforce k-anonymity
        if len(raw_results) < settings.min_k_anonymity:
            logger.info(
                "Suppressing results from %s (count %d < k=%d)",
                peer.id,
                len(raw_results),
                settings.min_k_anonymity,
            )
            continue

        for r in raw_results:
            federated_results.append(
                FederatedResult(
                    hashed_patient_id=hash_patient_id(
                        r.get("patient_id", 0), peer.id
                    ),
                    institution_id=peer.id,
                    institution_name=peer.name,
                    similarity_score=r.get("similarity_score", 0.0),
                    domain_scores=r.get("domain_scores", {}),
                    aggregate_info={
                        k: v
                        for k, v in r.items()
                        if k not in (
                            "patient_id",
                            "similarity_score",
                            "domain_scores",
                            "name",
                            "date_of_birth",
                            "mrn",
                            "ssn",
                            "address",
                            "phone",
                            "email",
                        )
                    },
                )
            )

    # Sort by similarity score descending
    federated_results.sort(key=lambda r: r.similarity_score, reverse=True)
    federated_results = federated_results[: request.top_k]

    return SimilarityResponse(
        results=federated_results,
        aggregates=_collect_aggregates(peer_results),
        total_results=len(federated_results),
        peers_queried=len(peers_to_query),
        peers_responded=peers_responded,
        query_time_ms=round(elapsed_ms, 2),
    )


@app.get(
    "/federation/peers",
    response_model=list[PeerResponse],
    dependencies=[Depends(require_local_caller)],
)
async def list_peers() -> list[PeerResponse]:
    """List all registered peers (admin only)."""
    registry = get_registry()
    peers = []
    for peer in registry.get_active_peers():
        peers.append(
            PeerResponse(
                id=peer.id,
                name=peer.name,
                endpoint_url=peer.endpoint_url,
                status=peer.status,
                registered_at=peer.registered_at,
                last_seen_at=peer.last_seen_at,
                capabilities=peer.capabilities,
                allowed_inbound=peer.allowed_inbound,
            )
        )
    return peers


@app.post(
    "/federation/peers/register",
    response_model=PeerResponse,
    dependencies=[Depends(require_local_caller)],
)
async def register_peer(request: PeerRegistrationRequest) -> PeerResponse:
    """Register a new peer institution."""
    registry = get_registry()

    institution = PeerInstitution(
        id=request.id,
        name=request.name,
        endpoint_url=request.endpoint_url,
        public_key=request.public_key,
        capabilities=request.capabilities,
        allowed_inbound=request.allowed_inbound,
    )

    try:
        registry.register_peer(institution)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return PeerResponse(
        id=institution.id,
        name=institution.name,
        endpoint_url=institution.endpoint_url,
        status=institution.status,
        registered_at=institution.registered_at,
        last_seen_at=institution.last_seen_at,
        capabilities=institution.capabilities,
        allowed_inbound=institution.allowed_inbound,
    )


@app.delete("/federation/peers/{peer_id}", dependencies=[Depends(require_local_caller)])
async def remove_peer(peer_id: str) -> dict[str, str]:
    """Remove a peer institution from the registry."""
    registry = get_registry()
    try:
        registry.remove_peer(peer_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"status": "removed", "peer_id": peer_id}


# ── Entrypoint ───────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "relay:app",
        host=settings.host,
        port=settings.port,
        reload=True,
        log_level="info",
    )
