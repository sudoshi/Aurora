"""The federation relay only receives approved, coded clinical fingerprints."""

import json

import httpx
import pytest
from pydantic import ValidationError

from app.routers import similarity
from app.services import federation_client as client, similarity_service


@pytest.fixture
def relay(monkeypatch):
    for key, value in {
        "federation_enabled": True,
        "federation_institution_id": "this-hospital",
        "federation_relay_url": "http://relay.test",
        "federation_local_api_token": "synthetic",
        "federation_query_approved_sources": "demo, test",
    }.items():
        monkeypatch.setattr(client.settings, key, value)
    vector = [0.5] * 256
    monkeypatch.setattr(
        client, "_fingerprint", lambda pid: ("demo", json.dumps(vector), "v1.0")
    )
    body = {
        "peers_queried": 1,
        "peers_responded": 1,
        "results": [{"patient_id": "must never be returned"}],
        "aggregates": [
            {
                "institution_id": "partner",
                "institution_name": "Test Partner",
                "suppressed": False,
                "patient_count": 15,
                "k_threshold": 5,
                "embedding_model": "fingerprint:clinical:v1.0",
                "mean_similarity": 0.75,
                "condition_counts": {"icd10cm:c43.9": 5},
                "age_band_counts": {"90+": 5, "40-49": 10},
            }
        ],
    }
    calls = []

    def transport(request):
        calls.append(request)
        return httpx.Response(200, json=body)

    original = httpx.AsyncClient
    monkeypatch.setattr(
        client.httpx,
        "AsyncClient",
        lambda **kw: original(transport=httpx.MockTransport(transport), **kw),
    )
    return calls, body


async def test_federated_search_keeps_local_patients_and_aggregates_separate(
    monkeypatch, relay
):
    calls, _ = relay

    def local(**params):
        assert params["filters"]["condition_codes"] == ["ICD10CM:C43.9"]
        return [similarity_service.SimilarPatient(patient_id=3, similarity_score=0.6)]

    monkeypatch.setattr(similarity_service, "search_similar", local)
    filters = {
        "conditions": ["ICD10CM:C43.9"],
        "genomics": ["BRAF"],
        "age_range": {"min": 45},
    }
    query = similarity.FederatedSearchRequest(patient_id=1001, filters=filters)
    result = await similarity.federated_search(query)
    assert result.local_status == result.federation.status == "ok"
    assert result.remote_results == 0
    assert result.results[0].patient_id == 3
    assert result.federation.aggregates[0].patient_count == 15
    assert "must never" not in result.model_dump_json()
    assert len(calls) == 1
    assert calls[0].headers["X-Federation-Token"] == "synthetic"
    assert str(calls[0].url) == "http://relay.test/federation/similarity"
    assert json.loads(calls[0].content) == {
        "filters": filters,
        "source_institution_id": "this-hospital",
        "embedding_model": "fingerprint:clinical:v1.0",
        "embedding": [0.5] * 256,
        "top_k": 20,
    }


@pytest.mark.parametrize(
    "filters",
    [
        {"conditions": ["free text"]},
        {"genomics": ["test patient"]},
        {"conditions": ["ICD10CM:invalid"]},
        {"age_range": {"max": 91}},
        {"age_range": {"max": 45, "min": 70}},
        {"patient_id": 20},
    ],
)
def test_refuses_uncoded_filters(filters):
    with pytest.raises(ValidationError):
        similarity.FederatedSearchRequest(patient_id=1, filters=filters)


@pytest.mark.parametrize(
    ("row", "status"),
    [
        (None, "not_approved"),
        (("unreviewed", "[1]", "v1.0"), "not_approved"),
        (("test", None, None), "no_fingerprint"),
        (("test", json.dumps([1] * 768), "v1.0"), "no_fingerprint"),
        (("test", json.dumps([0] * 256), "v1.0"), "no_fingerprint"),
    ],
)
async def test_never_sends_a_wrong_or_unapproved_vector(
    row, status, monkeypatch, relay
):
    monkeypatch.setattr(client, "_fingerprint", lambda pid: row)
    assert (await client.query_federation(1)).status == status
    assert not relay[0]


@pytest.mark.parametrize(
    "change",
    [
        {"embedding_model": "other"},
        {"condition_counts": {"patient name": 5}},
        {"condition_counts": {"icd10cm:c43.9": 1}},
        {"patient_count": 16},
        {"patient_id": 123},
        {"suppressed": True},
        {"age_band_counts": {"unknown": 5}},
    ],
)
async def test_does_not_surface_malformed_or_small_cells(change, relay):
    relay[1]["aggregates"][0].update(change)
    result = await client.query_federation(1)
    assert result.status == "unavailable"
    assert not result.aggregates


async def test_no_config_or_disabled_makes_no_calls(monkeypatch, relay):
    monkeypatch.setattr(client.settings, "federation_enabled", False)
    assert (await client.query_federation(1)).status == "disabled"
    monkeypatch.setattr(client.settings, "federation_enabled", True)
    monkeypatch.setattr(client.settings, "federation_local_api_token", "")
    assert (await client.query_federation(1)).status == "unavailable"
    assert not relay[0]


async def test_distinguishes_partial_unavailable_and_empty_peer_list(relay):
    _, data = relay
    data["peers_queried"] = 2
    assert (await client.query_federation(1)).status == "partial"
    data.update(peers_responded=0, aggregates=[])
    assert (await client.query_federation(1)).status == "unavailable"
    data.update(peers_queried=0)
    assert (await client.query_federation(1)).status == "no_peers"
