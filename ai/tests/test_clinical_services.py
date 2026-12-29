"""Synthetic similarity checks. The PostgreSQL tests exercise the same data path."""

from contextlib import nullcontext
from datetime import date
from types import SimpleNamespace as Row
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.routers import embeddings
from app.services import embedding_service as embedding
from app.services import similarity_service as similarity


def result(*rows, scalar=None):
    response = MagicMock()
    response.fetchall.return_value = list(rows)
    response.fetchone.return_value = rows[0] if rows else None
    response.scalar.return_value = scalar
    return response


def fake_reader(module, monkeypatch, *answers):
    session = MagicMock()
    session.execute.side_effect = list(answers)
    monkeypatch.setattr(module, "get_session", lambda: nullcontext(session))
    return session


def test_projection_only_contains_demographics_needed_for_the_summary(monkeypatch):
    today = date.today()
    session = fake_reader(
        embedding,
        monkeypatch,
        result(Row(id=11, gender="F", race=None, ethnicity=None, date_of_birth=today)),
        result(Row(condition_name="A", onset_date=today, status="active")),
        result(Row(medication_name="B", dosage="2", status="active")),
        result(Row(procedure_name="C", procedure_date=today)),
        result(
            Row(
                measurement_name="D",
                value_numeric=4.5,
                unit="ml",
                measurement_date=today,
            )
        ),
        result(
            Row(observation_name="E", category="imaging", value_as_string="example")
        ),
    )
    data = embedding._fetch_patient_data(11)
    assert data["demographics"]["age"] == 0
    assert data["conditions"][0]["name"] == "A"
    assert data["medications"][0]["dosage"] == "2"
    assert data["procedures"][0]["date"] == today
    assert data["measurements"][0]["value"] == 4.5
    assert data["observations"][0]["value"] == "example"
    assert all(
        params == {"pid": 11}
        for _, params in (c.args for c in session.execute.call_args_list)
    )
    assert "first_name" not in str(session.execute.call_args_list[0].args[0])


def test_missing_patient_never_generates_an_embedding(monkeypatch):
    session = fake_reader(embedding, monkeypatch, result())
    with pytest.raises(ValueError, match="not found"):
        embedding._fetch_patient_data(7)
    assert session.execute.call_count == 1


def test_persistence_updates_version_on_replacement(monkeypatch):
    session = fake_reader(embedding, monkeypatch, result())
    embedding._store_embedding(21, [0.25] * 768, "demo:v2")
    query, args = session.execute.call_args.args
    assert "model_version = excluded.model_version" in str(query)
    assert args["model"] == "demo:v2" and args["pid"] == 21
    assert args["embedding"].count(",") == 767
    assert set(query.compile().params) == set(args)


@pytest.mark.asyncio
async def test_bulk_work_distinguishes_missing_input_and_failed_inference(monkeypatch):
    submit = AsyncMock(
        side_effect=[ValueError("missing"), RuntimeError("offline"), [1.0]]
    )
    monkeypatch.setattr(embedding, "embed_patient", submit)
    assert await embedding.embed_patients_by_ids([11, 22, 33]) == {
        "total": 3,
        "failed": 1,
        "skipped": 1,
        "embedded": 1,
    }
    fake_reader(embedding, monkeypatch, result(Row(id=44), Row(id=55)))
    submit.side_effect = [RuntimeError("offline"), [1.0]]
    assert await embedding.embed_all_patients() == {
        "total": 2,
        "failed": 1,
        "skipped": 0,
        "embedded": 1,
    }


def test_empty_batch_is_not_an_instruction_to_embed_the_entire_database(
    client, monkeypatch
):
    all_patients = AsyncMock()
    monkeypatch.setattr(embedding, "embed_all_patients", all_patients)
    response = client.post("/api/ai/similarity/batch-embed", json={"patient_ids": []})
    assert response.status_code == 200
    assert response.json() == {"total": 0, "embedded": 0, "failed": 0, "skipped": 0}
    all_patients.assert_not_called()


def test_missing_observations_do_not_count_as_evidence_of_similarity():
    assert not any(similarity.compute_domain_similarity({}, {}).values())
    assert similarity._jaccard_similarity({"a", "b"}, {"a", "c"}) == pytest.approx(
        1 / 3
    )
    a = {"age": 20, "gender": "F", "medications": {"B"}}
    b = {
        "age": 50,
        "gender": "F",
        "conditions": {"A"},
        "medications": {"B", "C"},
        "genomics": {"G"},
    }
    scores = similarity.compute_domain_similarity(a, b)
    assert scores["treatment"] == 0.5
    assert scores["demographics"] == 0.5
    assert similarity._compute_weighted_score(0.5, scores) == pytest.approx(0.325)
    assert similarity._identify_differences(a, b) == [
        "Additional conditions: A",
        "Different medications: C",
        "Genomic differences: G",
        "Age difference: 30 years",
    ]


def test_search_only_reranks_records_from_the_same_encoder(monkeypatch):
    def person(pid, conditions, outcome):
        return Row(
            id=pid,
            age=31,
            gender="F",
            conditions=conditions,
            medications=["B"],
            genomics=[],
            labs=[],
            outcome=outcome,
        )

    session = fake_reader(
        similarity,
        monkeypatch,
        result(("[0.1,0.2]", "encoder:v1")),
        result(
            Row(patient_id=2, cosine_similarity=0.76),
            Row(patient_id=3, cosine_similarity=0.75),
        ),
        result(
            person(1, ["A"], None), person(2, [], None), person(3, ["A"], "Q" * 250)
        ),
    )
    filters = {
        "age_range": {"min": 0, "max": 99},
        "conditions": ["A"],
        "genomics": ["G"],
        "condition_codes": ["LOCAL:EXAMPLE"],
    }
    matches = similarity.search_similar(1, top_k=2, filters=filters)
    assert [m.patient_id for m in matches] == [3, 2]
    first = matches[0].to_dict()
    assert first["shared_conditions"] == ["A"] and first["shared_medications"] == ["B"]
    assert first["domain_scores"]["diagnosis"] == 1
    assert first["outcome_summary"] == "Q" * 200 + "..."
    assert matches[1].outcome_summary is None
    assert session.execute.call_count == 3
    statement, bound = session.execute.call_args_list[1].args
    assert "pe.model_version = :model" in str(statement)
    assert bound == {
        "embedding": "[0.1,0.2]",
        "top_k": 6,
        "min_age": 0,
        "max_age": 99,
        "exclude_pid": 1,
        "model": "encoder:v1",
        "cond_0": "A",
        "gen_0": "G",
        "code_0": "LOCAL:EXAMPLE",
    }
    assert set(statement.compile().params) == set(bound)
    assert session.execute.call_args_list[2].args[1] == {"ids": [1, 2, 3]}


@pytest.mark.parametrize(
    "row", [None, ("[1]", None), ("[1]", ""), ("[1]", "encoder:latest")]
)
def test_ambiguous_embedding_version_stops_before_match(monkeypatch, row):
    session = fake_reader(similarity, monkeypatch, result(row))
    with pytest.raises(ValueError):
        similarity.search_similar(99)
    session.execute.assert_called_once()


def test_no_match_has_no_rescoring_work(monkeypatch):
    session = fake_reader(
        similarity, monkeypatch, result(("[1]", "fixture:v1")), result()
    )
    assert similarity.search_similar(1, filters={"age_range": [30, 40]}) == []
    assert session.execute.call_count == 2
    assert similarity._clinical_sets([]) == {}


@pytest.mark.parametrize("total,expected", [(0, 0), (3, 33.3)])
def test_embedding_statistics_read_model_and_update_times(
    client, monkeypatch, total, expected
):
    stamp = "2026-02-01" if total else None
    count = int(bool(total))
    session = fake_reader(
        similarity,
        monkeypatch,
        result(scalar=total),
        result(scalar=count),
        result(Row(model_name="fixture:v2", cnt=1)) if count else result(),
        result(scalar=stamp),
        result(scalar=stamp),
    )
    response = client.get("/api/ai/similarity/stats")
    assert response.status_code == 200
    assert response.json() == {
        "total_patients": total,
        "embedded_patients": count,
        "coverage_pct": expected,
        "models": {"fixture:v2": 1} if count else {},
        "oldest_embedding": stamp,
        "newest_embedding": stamp,
    }
    assert "computed_at" in str(session.execute.call_args_list[-1].args[0])


@pytest.mark.parametrize(
    "url,body",
    [
        ("encode", {"text": "test"}),
        ("encode-batch", {"texts": ["test"]}),
        ("search", {"query": "test"}),
    ],
)
def test_encoder_outage_does_not_expose_payloads(client, monkeypatch, url, body):
    monkeypatch.setattr(
        embeddings,
        "get_sapbert_service",
        MagicMock(side_effect=RuntimeError("private example")),
    )
    response = client.post("/api/ai/" + url, json=body)
    assert response.status_code == 503
    assert "private example" not in response.text


@pytest.mark.parametrize("endpoint", ["embed", "search", "batch-embed", "stats"])
def test_provider_failures_do_not_echo_private_content(
    client, monkeypatch, caplog, endpoint
):
    secret = RuntimeError("private example")
    monkeypatch.setattr(embedding, "embed_patient", AsyncMock(side_effect=secret))
    monkeypatch.setattr(embedding, "embed_all_patients", AsyncMock(side_effect=secret))
    monkeypatch.setattr(similarity, "search_similar", MagicMock(side_effect=secret))
    monkeypatch.setattr(
        similarity, "get_embedding_stats", MagicMock(side_effect=secret)
    )
    url = "/api/ai/similarity/" + endpoint
    response = (
        client.get(url)
        if endpoint == "stats"
        else client.post(
            url, json={} if endpoint == "batch-embed" else {"patient_id": 1}
        )
    )
    assert response.status_code == (503 if endpoint == "embed" else 500)
    assert (
        "private example" not in response.text and "private example" not in caplog.text
    )
