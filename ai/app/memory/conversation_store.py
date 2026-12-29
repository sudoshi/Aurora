"""Conversation store on the ``app.abby_conversations`` and ``app.abby_messages`` tables.

Laravel owns both tables. They hold no embeddings, so similarity is computed here over
the user's recent messages. Database failures raise ``StoreUnavailable``.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

from sqlalchemy import text
from sqlalchemy.engine import Engine

from app.memory.store_errors import visible_failure

_STORE = "Conversation store"

# Each search embeds its candidates, so their number must stay bounded.
_SEARCH_CANDIDATES = 200


@dataclass
class MessageResult:
    """A single message returned from a store query."""

    id: int
    role: str
    content: str
    distance: float | None = None
    conversation_id: int | None = None
    created_at: Any = None


def _cosine_distance(a: Sequence[float], b: Sequence[float]) -> float:
    norms = math.sqrt(sum(float(x) ** 2 for x in a)) * math.sqrt(
        sum(float(y) ** 2 for y in b)
    )
    if norms == 0:
        return 1.0
    return 1.0 - sum(float(x) * float(y) for x, y in zip(a, b, strict=True)) / norms


class ConversationStore:
    """Reads and writes a user's own conversation messages.

    Parameters
    ----------
    engine:
        A SQLAlchemy ``Engine`` connected to the Aurora PostgreSQL database.
    embedder:
        Any object exposing ``encode(texts: list[str]) -> list[list[float]]``.
        Typically a ``sentence_transformers.SentenceTransformer`` instance.
        Only ``search_similar`` uses it.
    """

    def __init__(self, engine: Engine, embedder: Any) -> None:
        self._engine = engine
        self._embedder = embedder

    def store_message(
        self,
        *,
        conversation_id: int,
        role: str,
        content: str,
        user_id: int,
    ) -> int:
        """Add a message to the user's own conversation and return its id.

        Raises ``LookupError`` if the user has no such conversation.
        """
        with visible_failure(_STORE), self._engine.connect() as conn:
            row = conn.execute(
                text(
                    """
                    INSERT INTO app.abby_messages
                        (conversation_id, role, content, created_at)
                    SELECT c.id, :role, :content, CURRENT_TIMESTAMP
                    FROM app.abby_conversations c
                    WHERE c.id = :conversation_id
                      AND c.user_id = :user_id
                    RETURNING id
                    """
                ),
                {
                    "conversation_id": conversation_id,
                    "role": role,
                    "content": content,
                    "user_id": user_id,
                },
            ).fetchone()
            conn.commit()
        if row is None:
            raise LookupError(f"Conversation {conversation_id} not found for this user")
        return int(row[0])

    def search_similar(
        self,
        *,
        query: str,
        user_id: int,
        limit: int = 10,
        distance_threshold: float = 1.0,
    ) -> list[MessageResult]:
        """Return the user's recent messages closest to ``query``, closest first.

        Uses cosine distance over the user's latest messages only.
        """
        candidates = self.get_recent(user_id=user_id, limit=_SEARCH_CANDIDATES)
        if not candidates:
            return []
        query_vector, *vectors = self._embedder.encode(
            [query, *(message.content for message in candidates)]
        )
        scored = [
            MessageResult(
                id=message.id,
                role=message.role,
                content=message.content,
                distance=_cosine_distance(query_vector, vector),
                conversation_id=message.conversation_id,
                created_at=message.created_at,
            )
            for message, vector in zip(candidates, vectors, strict=True)
        ]
        close = [
            m
            for m in scored
            if m.distance is not None and m.distance < distance_threshold
        ]
        return sorted(close, key=lambda m: m.distance or 0.0)[:limit]

    def get_recent(
        self,
        *,
        user_id: int,
        limit: int = 20,
        conversation_id: int | None = None,
    ) -> list[MessageResult]:
        """Return the most recent messages for a user, newest first."""
        conversation_filter = ""
        params: dict[str, Any] = {"user_id": user_id, "limit": limit}
        if conversation_id is not None:
            conversation_filter = "AND m.conversation_id = :conversation_id"
            params["conversation_id"] = conversation_id

        with visible_failure(_STORE), self._engine.connect() as conn:
            rows = conn.execute(
                text(
                    f"""
                    SELECT m.id, m.role, m.content, m.created_at, m.conversation_id
                    FROM app.abby_messages m
                    JOIN app.abby_conversations c ON c.id = m.conversation_id
                    WHERE c.user_id = :user_id
                    {conversation_filter}
                    ORDER BY m.created_at DESC NULLS LAST, m.id DESC
                    LIMIT :limit
                    """
                ),
                params,
            ).fetchall()

        return [
            MessageResult(
                id=row[0],
                role=row[1],
                content=row[2],
                created_at=row[3],
                conversation_id=row[4],
            )
            for row in rows
        ]
