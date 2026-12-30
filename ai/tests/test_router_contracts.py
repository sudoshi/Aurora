"""Exercise the HTTP boundary with fixed synthetic data and no provider calls."""

import json
import math
from unittest.mock import AsyncMock, Mock

import pytest

from app.routers import fingerprint
from app.services import fingerprint_encoder as encoder

BASE = "/api/ai/fingerprint"
SAMPLES = [
    ("genomic", {"variants": [{"gene": "EXAMPLE", "variant_type": "SNV"}]}),
    ("volumetric", {"studies": [{"modality": "CT", "body_part": None}]}),
    ("clinical", {"conditions": [{"concept_name": "Synthetic record"}]}),
]


@pytest.fixture(autouse=True)
def structured(monkeypatch):
    monkeypatch.setattr(encoder.settings, "fingerprint_encoder", "structured")
    monkeypatch.setattr(
        encoder, "_embedding_with_model", AsyncMock(side_effect=AssertionError)
    )


@pytest.mark.parametrize(("dimension", "payload"), SAMPLES)
def test_encode_contract_is_versioned_finite_and_identifiable(
    client, dimension, payload
):
    response = client.post(
        f"{BASE}/encode/{dimension}", json={"patient_id": 8, **payload}
    )
    assert response.status_code == 200
    parsed = response.json()
    assert parsed["encoder_version"] == "structured-v3"
    assert parsed["patient_id"] == 8
    assert parsed["dimension"] == dimension
    assert 0 <= parsed["confidence"] <= 1
    vector = json.loads(parsed["vector"])
    assert len(vector) == 256 and all(math.isfinite(x) for x in vector)
    assert any(vector[:64]) and not any(vector[64:])
    assert math.sqrt(sum(n * n for n in vector)) == pytest.approx(1, abs=1e-5)
    encoder._embedding_with_model.assert_not_awaited()


@pytest.mark.parametrize(("dimension", "payload"), SAMPLES)
def test_encode_rejects_empty_or_unavailable_inputs(
    client, monkeypatch, dimension, payload
):
    url = f"{BASE}/encode/{dimension}"
    response = client.post(url, json={"patient_id": 8, next(iter(payload)): []})
    assert response.status_code == 422 and "usable" in response.json()["detail"]
    failure = AsyncMock(side_effect=RuntimeError("unpublished details"))
    monkeypatch.setattr(fingerprint, "encode_" + dimension, failure)
    response = client.post(url, json={"patient_id": 8, **payload})
    assert response.status_code == 503 and "unpublished" not in response.text


def test_fingerprint_lengths_use_millimeters_and_skip_incompatible_units(client):
    def vector(value, unit):
        measurement = {
            "measurement_type": "RECIST",
            "value_numeric": value,
            "unit": unit,
        }
        response = client.post(
            f"{BASE}/encode/volumetric",
            json={"patient_id": 1, "studies": [{"measurements": [measurement]}]},
        )
        return json.loads(response.json()["vector"])

    assert vector(1, "cm") == vector(10, "mm")
    assert vector(10, "mm")[7] > 0
    for pair in ((12, "mm2"), (1, None), (-1, "mm")):
        assert vector(*pair)[7] == 0


def test_outcome_uses_only_versioned_complete_responses(client, monkeypatch):
    url = BASE + "/outcome/compute"
    scores = dict(
        tumor_response=None,
        treatment_tolerance=None,
        lab_trajectory=None,
        disease_stability=None,
        care_intensity=0,
        composite=0,
    )
    compute = Mock(return_value=scores)
    monkeypatch.setattr(fingerprint, "compute_outcome", compute)
    response = client.post(url, json={"patient_id": 7})
    assert response.status_code == 200
    assert response.json() == dict(
        scores, patient_id=7, calculation_version="confirmed-assessments-v2"
    )
    compute.assert_called_once_with(7)
    for broken in (
        {},
        dict(scores, composite=-0.2),
        dict(scores, tumor_response=float("nan")),
    ):
        compute.return_value = broken
        assert client.post(url, json={"patient_id": 7}).status_code == 503
    compute.side_effect = RuntimeError("unpublished details")
    response = client.post(url, json={"patient_id": 7})
    assert response.status_code == 503 and "unpublished" not in response.text


def test_explanation_is_optional_and_preserves_order(client, monkeypatch):
    url = BASE + "/explain"
    generate = AsyncMock(return_value=[None, "Text"])
    monkeypatch.setattr(fingerprint, "explain_similarity", generate)
    payload = {"query_patient_id": 1, "similar_patient_ids": [3, 4]}
    assert client.post(url, json=payload).json()["explanations"] == [None, "Text"]
    generate.side_effect = RuntimeError("unpublished details")
    assert client.post(url, json=payload).json()["explanations"] == [None, None]
