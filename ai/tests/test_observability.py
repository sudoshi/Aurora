"""Only operational fields cross the AI log and metrics boundaries."""

import json
import secrets
from unittest.mock import AsyncMock, Mock, patch
from uuid import UUID

import pytest

from app.config import settings
from app.observability import access
from app.services.biomcp_service import _search


def test_metrics_are_off_unless_enabled_and_authenticated(client, monkeypatch):
    monkeypatch.setattr(settings, "metrics_token", "")
    assert client.get("/internal/metrics").status_code == 404
    token = secrets.token_hex()
    monkeypatch.setattr(settings, "metrics_token", token)
    assert client.get("/internal/metrics").status_code == 403
    assert (
        client.get(
            "/internal/metrics", headers={"Authorization": "Bearer invalid"}
        ).status_code
        == 403
    )
    reply = client.get(
        "/internal/metrics", headers={"Authorization": f"Bearer {token}"}
    )
    assert reply.status_code == 200
    assert "aurora_ai_duration_seconds" in reply.text
    assert "text/plain" in reply.headers["content-type"]
    assert token not in reply.text


def test_request_correlates_without_logging_request_content(client, monkeypatch):
    token = secrets.token_hex()
    monkeypatch.setattr(settings, "metrics_token", token)
    with patch.object(access, "info") as capture:
        response = client.get(
            "/synthetic-only?question=private",
            headers={"X-Request-ID": "test-trace.01"},
        )
    assert response.headers["X-Request-Id"] == "test-trace.01"
    event = json.loads(capture.call_args.args[0])
    assert event.keys() == {"request_id", "service", "status", "duration_ms"}
    assert event["request_id"] == "test-trace.01"
    assert event["status"] == response.status_code
    assert UUID(
        client.get("/synthetic-only", headers={"X-Request-ID": "invalid id"}).headers[
            "X-Request-ID"
        ]
    )
    exposition = client.get(
        "/internal/metrics", headers={"Authorization": f"Bearer {token}"}
    ).text
    assert 'aurora_ai_duration_seconds_count{status="4xx"}' in exposition
    for label in ("test-trace.01", "synthetic-only", "private"):
        assert label not in exposition


@pytest.mark.asyncio
async def test_evidence_latency_counts_success_and_error_without_identifiers(
    client, monkeypatch
):
    token = secrets.token_hex()
    monkeypatch.setattr(settings, "metrics_token", token)
    source = AsyncMock()
    source.call_tool.return_value = Mock(
        isError=False,
        structuredContent={
            "schema": "biomcp.article-page/v1",
            "status": "complete",
            "result": {"items": []},
        },
    )
    query = {"limit": 3, "text": "private-query"}
    await _search(source, "article", query)
    source.call_tool.side_effect = RuntimeError("example failure")
    await _search(source, "article", query)
    metrics = client.get(
        "/internal/metrics", headers={"Authorization": f"Bearer {token}"}
    ).text
    for result in ("ok", "error"):
        assert (
            'aurora_evidence_duration_seconds_count{outcome="'
            + result
            + '",source="article"}'
            in metrics
        )
    assert "private-query" not in metrics
    assert "example failure" not in metrics
