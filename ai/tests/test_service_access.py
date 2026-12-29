"""AI, metrics and relay credentials have distinct roles."""

import secrets

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.config import settings
from app.main import app


def test_health_is_public_but_service_is_unavailable_without_an_identity(monkeypatch):
    client = TestClient(app)
    for token in ("", " " * 64, "incomplete"):
        monkeypatch.setattr(settings, "ai_service_token", SecretStr(token))
        assert client.get("/api/ai/health").status_code == 200
        result = client.post("/api/ai/similarity/search", json={})
        assert result.status_code == 503
        assert result.json() == {"detail": "Service unavailable"}


@pytest.mark.parametrize(
    "endpoint",
    [
        "/api/ai/similarity/federated",
        "/api/ai/abby/chat",
        "/api/ai/abby/draft-decision",
        "/api/ai/fingerprint/encode/clinical",
        "/api/ai/imaging/segment",
    ],
)
def test_authentication_precedes_body_validation(client, monkeypatch, endpoint):
    for other in ("metrics_token", "federation_local_api_token"):
        token = secrets.token_hex(32)
        monkeypatch.setattr(settings, other, token)
        other_client = TestClient(app)
        assert other_client.post(endpoint, json={}).status_code == 401
        result = other_client.post(
            endpoint, headers={"Authorization": "Bearer " + token}, json={}
        )
        assert result.status_code == 401
        assert token not in result.text
    assert client.post(endpoint, json={}).status_code == 422


def test_internal_docs_require_application_and_token_is_redacted(client):
    assert TestClient(app).get("/api/ai/openapi.json").status_code == 401
    response = client.get("/api/ai/openapi.json")
    assert response.status_code == 200
    secret = settings.ai_service_token.get_secret_value()
    assert secret not in response.text
    assert secret not in repr(settings)
