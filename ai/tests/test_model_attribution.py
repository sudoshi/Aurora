"""Offline checks of encoder identity, privacy, and explicit model configuration."""

from contextlib import nullcontext
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from pydantic import ValidationError

from app import db
from app.config import Settings, settings
from app.services import embedding_service as encoder
from app.services import sapbert
from app.services.llm_utils import call_ollama_json


VECTOR = [1.0] + [0.0] * 767


@pytest.mark.parametrize(
    "name", ["latest", "unstable:Latest", "tagless", "registry:5000/tagless", "test:"]
)
def test_local_inference_requires_a_specific_model_tag(name):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, ollama_model=name)


def test_default_model_config_is_offline_and_provider_aliases_are_rejected():
    config = Settings(
        _env_file=None, ollama_model="", ollama_base_url="http://example.invalid"
    )
    assert config.ollama_base_url == ""
    assert config.agency_api_base_url == ""
    with pytest.raises(ValidationError):
        Settings(_env_file=None, claude_model="provider-latest")
    with pytest.raises(ValidationError):
        Settings(_env_file=None, claude_model="", claude_api_key="fixture")
    assert (
        Settings(_env_file=None, ollama_model="org/runner:v2").ollama_model
        == "org/runner:v2"
    )


@pytest.fixture
def local_encoding(monkeypatch):
    service = MagicMock()
    service.encode_single.return_value = VECTOR
    monkeypatch.setattr(sapbert, "get_sapbert_service", lambda: service)
    monkeypatch.setattr(settings, "ollama_base_url", "http://synthetic.invalid")
    monkeypatch.setattr(settings, "ollama_model", "fixture:v1")
    return service


@pytest.mark.asyncio
async def test_encoder_fallback_records_the_encoder_that_produced_the_vector(
    local_encoding, monkeypatch, mock_ollama, caplog
):
    monkeypatch.setattr(
        encoder, "_fetch_patient_data", lambda _: {"demographics": {"age": 20}}
    )
    stored = MagicMock()
    monkeypatch.setattr(encoder, "_store_embedding", stored)
    assert await encoder.embed_patient(1) == VECTOR
    stored.assert_called_once_with(1, VECTOR, settings.sapbert_model)
    mock_ollama.assert_not_called()
    # Construction succeeds but inference fails. Instantiating the local service
    # again cannot determine which service supplied the result.
    local_encoding.encode_single.side_effect = RuntimeError("private example")
    mock_ollama.return_value.json.return_value = {
        "model": "fixture:v1",
        "embeddings": [VECTOR],
    }
    assert await encoder.embed_patient(2) == VECTOR
    stored.assert_called_with(2, VECTOR, "ollama/fixture:v1")
    assert mock_ollama.call_args.kwargs["json"]["model"] == "fixture:v1"
    assert "private example" not in caplog.text


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "output",
    [
        {},
        {"embeddings": []},
        {"embeddings": [[0.0] * 768]},
        {"embeddings": [[0.2] * 32]},
        {"embeddings": [[float("nan")] * 768]},
        {"embeddings": [[True] * 768]},
        {"embeddings": [[float("inf")] * 768]},
        {"embeddings": [VECTOR, VECTOR]},
        {"embeddings": [VECTOR], "model": "different:v3"},
    ],
)
async def test_incompatible_encoder_output_never_reaches_storage(
    output, local_encoding, mock_ollama, monkeypatch
):
    local_encoding.encode_single.return_value = []
    mock_ollama.return_value.json.return_value = output
    monkeypatch.setattr(
        encoder, "_fetch_patient_data", lambda _: {"demographics": {"age": 20}}
    )
    store = MagicMock()
    monkeypatch.setattr(encoder, "_store_embedding", store)
    with pytest.raises(RuntimeError, match="No embedding backend"):
        await encoder.embed_patient(4)
    store.assert_not_called()


@pytest.mark.asyncio
async def test_disabled_fallback_makes_no_request(
    local_encoding, mock_ollama, monkeypatch
):
    local_encoding.encode_single.side_effect = RuntimeError("missing")
    monkeypatch.setattr(settings, "ollama_model", "")
    with pytest.raises(RuntimeError):
        await encoder.compute_embedding("synthetic")
    mock_ollama.assert_not_called()


def test_generated_summary_uses_latest_values_and_omits_identifiers_and_stopped_medications():
    history = {
        "demographics": {
            "patient_id": 4567,
            "age": 0,
            "gender": "F",
            "first_name": "Excluded",
        },
        "conditions": [{"name": "Example A", "onset_date": "2026-01-02"}],
        "medications": [
            {"name": "Example active", "status": "active", "dosage": "2 units"},
            *[
                {"name": "old entry", "status": s}
                for s in ("completed", "discontinued", "stopped", None)
            ],
        ],
        "procedures": [{"name": "Example B", "date": "2025-03-01"}],
        "measurements": [
            {"name": "Test A", "value": 0, "unit": "mg"},
            {"name": "Test A", "value": 89},
        ],
        "observations": [
            {"name": "G", "category": "genomic", "value": "example"},
            {"name": "I", "category": "imaging", "value": "example"},
            {"name": "O", "category": None, "value": "example"},
        ],
    }
    raw = encoder.build_patient_text(history)
    for label in (
        "0yo F",
        "Example A (2026)",
        "Example B (2025)",
        "Example active 2 units",
        "Test A 0 mg",
        "G example",
        "I example",
        "O example",
    ):
        assert label in raw
    for excluded in ("4567", "Excluded", "old entry", "89"):
        assert excluded not in raw
    history["medications"] = history["medications"][1:]
    assert "old entry" not in encoder.build_patient_text(history)


def test_concept_lookup_binds_vector_and_limit_separately(monkeypatch):
    session = MagicMock()
    session.execute.return_value = [
        SimpleNamespace(
            concept_id=1,
            concept_name="example",
            similarity=0.7,
            domain_id="example-domain",
            vocabulary_id="local",
            standard_concept="S",
        )
    ]
    monkeypatch.setattr(db, "get_session", lambda: nullcontext(session))
    assert db.search_nearest(VECTOR, top_k=3)[0]["similarity"] == 0.7
    sql, values = session.execute.call_args.args
    assert set(sql.compile().params) == set(values) == {"embedding", "top_k"}
    assert values["top_k"] == 3 and values["embedding"].startswith("[1.0,0.0")


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "response", ["[1,2]", "null", "malformed private example", "42"]
)
async def test_invalid_model_payloads_do_not_enter_logs(response, mock_ollama, caplog):
    mock_ollama.return_value.json.return_value = {"response": response}
    assert await call_ollama_json("fixture") == {}
    assert "private example" not in caplog.text
