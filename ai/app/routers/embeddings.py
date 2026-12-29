"""Embeddings router - SapBERT encoding and pgvector similarity search."""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.config import settings

from app.db import search_nearest
from app.services.sapbert import get_sapbert_service

router = APIRouter()


# ── Request/Response models ──────────────────────────────────────────────────


class EmbeddingRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4096)


class EmbeddingResponse(BaseModel):
    embedding: list[float]
    model: str


class BatchEmbeddingRequest(BaseModel):
    texts: list[str] = Field(min_length=1)


class BatchEmbeddingResponse(BaseModel):
    embeddings: list[list[float]]
    model: str
    count: int


class ConceptSearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=4096)
    top_k: int = Field(default=10, ge=1, le=100)


class ConceptCandidate(BaseModel):
    concept_id: int
    concept_name: str
    domain_id: str
    vocabulary_id: str
    score: float
    strategy: str


class ConceptSearchResponse(BaseModel):
    query: str
    candidates: list[ConceptCandidate]


# ── Endpoints ────────────────────────────────────────────────────────────────


@router.post("/encode", response_model=EmbeddingResponse)
async def encode_text(request: EmbeddingRequest) -> EmbeddingResponse:
    """Encode a single text into a 768-dim SapBERT embedding."""
    try:
        service = get_sapbert_service()
        embedding = service.encode_single(request.text)

        return EmbeddingResponse(
            embedding=embedding,
            model=settings.sapbert_model,
        )
    except Exception as e:
        raise HTTPException(
            status_code=503, detail="Concept encoder or reference data unavailable"
        ) from e


@router.post("/encode-batch", response_model=BatchEmbeddingResponse)
async def encode_batch(request: BatchEmbeddingRequest) -> BatchEmbeddingResponse:
    """Encode a batch of texts into 768-dim SapBERT embeddings."""
    if len(request.texts) > 256:
        raise HTTPException(status_code=400, detail="Batch size must be <= 256")

    try:
        service = get_sapbert_service()
        embeddings = service.encode(request.texts)

        return BatchEmbeddingResponse(
            embeddings=embeddings,
            model=settings.sapbert_model,
            count=len(embeddings),
        )
    except Exception as e:
        raise HTTPException(
            status_code=503, detail="Concept encoder or reference data unavailable"
        ) from e


@router.post("/search", response_model=ConceptSearchResponse)
async def similarity_search(request: ConceptSearchRequest) -> ConceptSearchResponse:
    """Search for similar concepts using SapBERT embeddings and pgvector."""
    try:
        service = get_sapbert_service()

        # Encode the query text
        query_embedding = service.encode_single(request.query)

        # Search pgvector for nearest neighbors
        results = search_nearest(query_embedding, top_k=request.top_k)

        candidates = [
            ConceptCandidate(
                concept_id=r["concept_id"],  # type: ignore[arg-type]
                concept_name=str(r["concept_name"]),
                domain_id=str(r.get("domain_id", "")),
                vocabulary_id=str(r.get("vocabulary_id", "")),
                score=float(r["similarity"]),  # type: ignore[arg-type]
                strategy="sapbert_cosine",
            )
            for r in results
        ]

        return ConceptSearchResponse(
            query=request.query,
            candidates=candidates,
        )
    except Exception as e:
        raise HTTPException(
            status_code=503, detail="Concept encoder or reference data unavailable"
        ) from e
