"""Authentication, policy and audit tests for /federation/respond."""

import json
import time
from types import SimpleNamespace

import pytest
from httpx import ASGITransport, AsyncClient

import relay
from config import settings
from crypto import generate_institution_keypair
from envelope import RequestGuard, build_query, signed
from registry import FederationRegistry, PeerInstitution

TOKEN = {"X-Federation-Token": "test-token"}


@pytest.fixture
def responder(tmp_path, monkeypatch):
    """Configure this process as institution 'local' with one trusted peer."""
    own_private, own_public = generate_institution_keypair()
    peer_private, peer_public = generate_institution_keypair()
    key_path = tmp_path / "signing.key"
    key_path.write_text(own_private.hex())
    cohort_path = tmp_path / "cohort.json"
    patients = [{"embedding": [1.0, 0.0], "age": 50, "conditions": ["Melanoma"]}] * 10
    cohort_path.write_text(
        json.dumps({"embedding_model": "synthetic", "patients": patients})
    )
    audit_path = tmp_path / "audit.jsonl"
    for name, value in {
        "institution_id": "local",
        "signing_key_path": str(key_path),
        "local_api_token": "test-token",
        "respond_enabled": True,
        "local_cohort_path": str(cohort_path),
        "audit_log_path": str(audit_path),
        "registry_file": str(tmp_path / "registry.json"),
        "min_k_anonymity": 5,
    }.items():
        monkeypatch.setattr(settings, name, value)
    registry = FederationRegistry()
    registry.register_peer(
        PeerInstitution(
            id="peer",
            name="Peer",
            endpoint_url="http://127.0.0.1:1",
            public_key=peer_public.hex(),
            allowed_inbound=["similarity"],
        )
    )
    monkeypatch.setattr(relay, "_registry", registry)
    monkeypatch.setattr(relay, "_guard", RequestGuard())
    monkeypatch.setattr(relay, "_cohort", None)
    return SimpleNamespace(
        peer_key=peer_private,
        own_public=own_public.hex(),
        registry=registry,
        audit_path=audit_path,
        cohort_path=cohort_path,
    )


def _query(target="local", **overrides):
    base = {
        "query_type": "similarity",
        "payload": {"embedding": [1.0, 0.0], "embedding_model": "synthetic"},
        "source_institution_id": "peer",
        "max_results": 20,
    }
    return {**build_query(base, target), **overrides}


async def _request(method, path, **kwargs):
    transport = ASGITransport(app=relay.app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        return await client.request(method, path, **kwargs)


async def _respond(message):
    return await _request("POST", "/federation/respond", json=message)


@pytest.mark.asyncio
async def test_disabled_by_default(responder, monkeypatch):
    assert type(settings).model_fields["respond_enabled"].default is False
    monkeypatch.setattr(settings, "respond_enabled", False)
    assert (await _respond(signed(_query(), responder.peer_key))).status_code == 403


@pytest.mark.asyncio
async def test_answers_trusted_peer_with_signed_aggregate(responder):
    query = signed(_query(), responder.peer_key)
    resp = await _respond(query)
    assert resp.status_code == 200
    body = resp.json()
    assert body["results"] == []
    assert body["patient_count"] == 10
    assert body["query_id"] == query["query_id"]
    assert relay.is_authentic(body, responder.own_public)


@pytest.mark.asyncio
async def test_unauthenticated_queries_are_rejected(responder):
    stranger_key, _ = generate_institution_keypair()
    good = signed(_query(), responder.peer_key)
    cases = [
        _query(signature=""),
        signed(_query(), stranger_key),
        {**good, "payload": {"embedding": [0.0, 1.0]}},
        signed(_query(target="someone-else"), responder.peer_key),
        signed(_query(issued_at=time.time() - 3600), responder.peer_key),
        signed(_query(source_institution_id="unknown"), responder.peer_key),
    ]
    for message in cases:
        assert (await _respond(message)).status_code == 401


@pytest.mark.asyncio
async def test_replay_is_rejected(responder):
    query = signed(_query(), responder.peer_key)
    assert (await _respond(query)).status_code == 200
    assert (await _respond(query)).status_code == 401


@pytest.mark.asyncio
async def test_suspended_peer_is_rejected(responder):
    responder.registry.update_status("peer", "suspended")
    assert (await _respond(signed(_query(), responder.peer_key))).status_code == 401


@pytest.mark.asyncio
async def test_query_type_must_be_granted_to_the_peer(responder):
    query = _query(query_type="aggregate_stats", payload={})
    assert (await _respond(signed(query, responder.peer_key))).status_code == 403


@pytest.mark.asyncio
async def test_rate_limit(responder, monkeypatch):
    monkeypatch.setattr(settings, "respond_rate_limit_per_hour", 1)
    assert (await _respond(signed(_query(), responder.peer_key))).status_code == 200
    assert (await _respond(signed(_query(), responder.peer_key))).status_code == 429


@pytest.mark.asyncio
async def test_malformed_and_invalid_payloads(responder):
    assert (await _respond({"query_type": "similarity"})).status_code == 422
    assert (await _respond([1, 2])).status_code == 422
    query = _query(
        payload={"embedding": [1.0, 0.0, 0.0], "embedding_model": "synthetic"}
    )
    assert (await _respond(signed(query, responder.peer_key))).status_code == 422


@pytest.mark.asyncio
async def test_unreadable_cohort_is_an_error_not_an_empty_answer(responder):
    responder.cohort_path.write_text("{")
    assert (await _respond(signed(_query(), responder.peer_key))).status_code == 503


@pytest.mark.asyncio
async def test_audit_records_decisions_without_query_content(responder):
    await _respond(signed(_query(), responder.peer_key))
    await _respond(_query(signature=""))
    text = responder.audit_path.read_text()
    records = [json.loads(line) for line in text.splitlines()]
    assert [r["outcome"] for r in records] == ["answered", "unauthenticated"]
    assert records[0]["source_institution_id"] == "peer"
    assert len(records[0]["payload_sha256"]) == 64
    assert "embedding" not in text


@pytest.mark.asyncio
async def test_local_endpoints_require_token(responder):
    new_peer = {
        "id": "evil",
        "name": "Evil",
        "endpoint_url": "http://127.0.0.1:1",
        "public_key": "aa",
        "allowed_inbound": ["similarity"],
    }
    query = {
        "embedding": [1.0, 0.0],
        "embedding_model": "synthetic",
        "source_institution_id": "local",
    }
    generic = {
        "query_type": "similarity",
        "payload": {},
        "source_institution_id": "local",
    }
    calls = [
        ("POST", "/federation/peers/register", new_peer),
        ("DELETE", "/federation/peers/peer", None),
        ("GET", "/federation/peers", None),
        ("POST", "/federation/similarity", query),
        ("POST", "/federation/query", generic),
    ]
    for method, path, body in calls:
        assert (await _request(method, path, json=body)).status_code == 401
    assert responder.registry.get_peer("evil") is None
    assert responder.registry.get_peer("peer") is not None
    assert (await _request("GET", "/federation/peers", headers=TOKEN)).is_success


@pytest.mark.asyncio
async def test_relay_will_not_sign_for_another_institution(responder):
    body = {
        "embedding": [1.0, 0.0],
        "embedding_model": "synthetic",
        "source_institution_id": "peer",
    }
    resp = await _request("POST", "/federation/similarity", json=body, headers=TOKEN)
    assert resp.status_code == 403


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("institution_id", ""),
        ("local_api_token", ""),
        ("local_cohort_path", ""),
        ("signing_key_path", "/nonexistent"),
        ("min_k_anonymity", 1),
    ],
)
def test_incomplete_configuration_refuses_to_start(responder, monkeypatch, name, value):
    relay._validate_configuration()
    monkeypatch.setattr(settings, name, value)
    with pytest.raises(RuntimeError):
        relay._validate_configuration()


def test_requester_rejects_untrusted_responses(responder):
    key, public = generate_institution_keypair()
    peer = PeerInstitution(
        id="remote", name="R", endpoint_url="http://127.0.0.1:1", public_key=public.hex()
    )
    query = {"query_id": "q" * 32}
    body = {"institution_id": "remote", "query_id": "q" * 32, "results": []}
    assert relay._accept_response(peer, query, signed(body, key)) is not None
    assert relay._accept_response(peer, query, body) is None
    for change in ({"query_id": "other"}, {"institution_id": "peer"}, {"results": 1}):
        assert relay._accept_response(peer, query, signed({**body, **change}, key)) is None


def test_requester_drops_aggregates_below_its_own_k(responder, monkeypatch):
    monkeypatch.setattr(settings, "min_k_anonymity", 10)
    aggregate = {
        "suppressed": False,
        "k_threshold": 5,
        "patient_count": 20,
        "condition_counts": {"melanoma": 5},
        "age_band_counts": {},
    }
    peer = responder.registry.get_peer("peer")
    assert relay._collect_aggregates([(peer, {"aggregate": aggregate})]) == []
