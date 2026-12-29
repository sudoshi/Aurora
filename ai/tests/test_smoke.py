"""Smoke tests for Aurora AI service."""


def test_openapi_includes_the_supported_beta_routes(client):
    paths = client.get("/api/ai/openapi.json").json()["paths"]
    for name in (
        "abby/chat",
        "abby/draft-decision",
        "imaging/volume",
        "decision-support/trial-match",
    ):
        assert "post" in paths[f"/api/ai/{name}"]


def test_health_with_fixture(client):
    """Health endpoint works via the shared client fixture."""
    response = client.get("/api/ai/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
