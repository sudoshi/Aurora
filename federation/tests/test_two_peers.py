"""End-to-end federation between two isolated relay processes on loopback."""

import json
from dataclasses import replace

import pytest

from crypto import generate_institution_keypair
from examples.two_peers import running_peers


@pytest.fixture
def peers(tmp_path):
    with running_peers(tmp_path) as started:
        yield started


def test_similarity_round_trip_both_directions(peers):
    a, b = peers
    a.trust(b, ["similarity"])
    b.trust(a, ["similarity"])

    from_a = b.search()
    assert from_a["peers_responded"] == 1
    assert from_a["results"] == []
    [aggregate] = from_a["aggregates"]
    assert aggregate["institution_id"] == "a"
    assert aggregate["patient_count"] == 10  # 12 floored to a multiple of 5
    assert aggregate["condition_counts"] == {"icd10cm:c43.9": 10}

    # b answers, but its 3 matches are suppressed.
    from_b = a.search()
    assert from_b["peers_responded"] == 1
    assert from_b["aggregates"] == []

    [record] = map(json.loads, (b.directory / "audit.jsonl").read_text().splitlines())
    assert (record["outcome"], record["suppressed"]) == ("answered", True)


def test_generic_query_round_trip(peers):
    a, b = peers
    a.trust(b, ["aggregate_stats"])
    b.trust(a, [])
    response = b.call(
        "POST",
        "/federation/query",
        {
            "query_type": "aggregate_stats",
            "payload": {"filters": {"conditions": ["ICD10CM:C43.9"]}},
            "source_institution_id": "b",
        },
    )
    [aggregate] = response.json()["aggregates"]
    assert aggregate["patient_count"] == 10
    assert aggregate["age_band_counts"] == {"50-59": 10}


def test_vectors_from_another_model_are_refused(peers):
    a, b = peers
    a.trust(b, ["similarity"])
    b.trust(a, [])
    assert b.search("fingerprint:genomic:synthetic")["peers_responded"] == 0


def test_registration_alone_grants_no_access(peers):
    a, b = peers
    a.trust(b, [])
    b.trust(a, [])
    result = b.search()
    assert (result["peers_queried"], result["peers_responded"]) == (1, 0)
    assert result["aggregates"] == []


def test_peer_with_a_different_key_is_refused(peers):
    a, b = peers
    _, wrong_public = generate_institution_keypair()
    a.trust(replace(b, public_key=wrong_public.hex()), ["similarity"])
    b.trust(a, [])
    assert b.search()["peers_responded"] == 0
