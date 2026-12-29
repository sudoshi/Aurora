"""Tests for machine-readable provenance/verification flags on imaging AI outputs.

Aurora's imaging AI outputs (segmentation, volume, feature extraction, response
assessment) are NOT verified clinical measurements. Each API response must carry
``data_source``, ``verified`` (False), and a non-empty ``disclaimer`` so no
consumer can mistake mock or AI-derived output for a verified clinical finding.
"""

from unittest.mock import AsyncMock, patch

import pytest

from app.services.segmentation_service import run_segmentation


@pytest.fixture
def mock_no_measurements():
    """Patch the DB measurement fetch to return an empty list (no real DB)."""
    with patch(
        "app.routers.imaging._fetch_study_measurements",
        new_callable=AsyncMock,
    ) as mocked:
        mocked.return_value = []
        yield mocked


@pytest.fixture
def mock_measurements():
    """Patch the DB measurement fetch to return one tumor-volume measurement."""
    with patch(
        "app.routers.imaging._fetch_study_measurements",
        new_callable=AsyncMock,
    ) as mocked:
        mocked.return_value = [
            {
                "measurement_type": "tumor_volume",
                "target_lesion": True,
                "value_numeric": 25.0,
                "unit": "cm3",
                "measured_by": "radiologist",
                "measured_at": "2025-01-01T00:00:00",
            }
        ]
        yield mocked


@pytest.mark.asyncio
async def test_run_segmentation_includes_data_source():
    """The segmentation service itself originates the mock_model provenance."""
    # ollama_base_url is unreachable in tests -> falls back to canned ai_analysis
    result = await run_segmentation(study_id=1, body_site="chest")
    assert result["data_source"] == "mock_model"
    assert result["structure_count"] > 0


@pytest.mark.asyncio
async def test_run_segmentation_degraded_when_ollama_unreachable():
    """When Ollama is unreachable the canned ai_analysis -> ai_status=degraded.

    Structures/volumes are deterministic and must still be returned.
    """
    # ollama_base_url is unreachable in tests -> canned ai_analysis fallback
    result = await run_segmentation(study_id=1, body_site="chest")
    assert result["ai_status"] == "degraded"
    assert result["structure_count"] > 0


@pytest.mark.asyncio
async def test_run_segmentation_ok_when_ollama_succeeds():
    """When the LLM call succeeds, ai_status is 'ok'."""
    mock_response = AsyncMock()
    mock_response.raise_for_status = lambda: None
    mock_response.json = lambda: {
        "response": '{"summary": "ok", "notable_findings": [], "quality_assessment": "good"}'
    }
    with patch("httpx.AsyncClient.post", new_callable=AsyncMock) as mocked:
        mocked.return_value = mock_response
        result = await run_segmentation(study_id=1, body_site="chest")
    assert result["ai_status"] == "ok"


def test_segment_response_degraded_on_ollama_failure(client):
    """Endpoint stays 200 with usable structures but ai_status=degraded.

    No mock_ollama fixture here -> the real (unreachable) Ollama URL is used,
    forcing the canned fallback path.
    """
    resp = client.post(
        "/api/ai/imaging/segment",
        json={"study_id": 1, "body_site": "chest"},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["ai_status"] == "degraded"
    assert body["structure_count"] > 0
    assert body["data_source"] == "mock_model"
    assert body["mock"] is True
    assert body["computed"] is False


def test_segment_response_ok_when_ollama_succeeds(client, mock_ollama):
    """With a working (mocked) LLM, the endpoint reports ai_status=ok."""
    mock_ollama.return_value.json.return_value = {
        "response": '{"summary": "ok", "notable_findings": [], "quality_assessment": "good"}'
    }
    resp = client.post(
        "/api/ai/imaging/segment",
        json={"study_id": 1, "body_site": "chest"},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["ai_status"] == "ok"


def test_segment_response_carries_provenance(client, mock_ollama):
    resp = client.post(
        "/api/ai/imaging/segment",
        json={"study_id": 1, "body_site": "chest"},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["data_source"] == "mock_model"
    assert body["mock"] is True
    assert body["computed"] is False
    assert body["verified"] is False
    assert isinstance(body["disclaimer"], str) and body["disclaimer"]
    assert "Research use only" in body["disclaimer"]


def test_volume_response_carries_provenance(client, mock_ollama, mock_measurements):
    resp = client.post(
        "/api/ai/imaging/volume",
        json={"study_id": 1, "measurement_type": "tumor_volume"},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["data_source"] == "computed_from_measurements"
    assert body["volume_cm3"] == 25.0
    assert body["measurement_count"] == 1
    mock_ollama.assert_not_called()
    assert body["verified"] is False
    assert isinstance(body["disclaimer"], str) and body["disclaimer"]
    assert "Research use only" in body["disclaimer"]


def test_feature_response_carries_provenance(client, mock_ollama, mock_measurements):
    mock_ollama.return_value.json.return_value = {
        "response": '{"features":[{"feature_name":"Recorded value","category":"other","value":"25 cm3","confidence":0.88}]}'
    }
    resp = client.post(
        "/api/ai/imaging/extract-features",
        json={"study_id": 1},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["data_source"] == "ai_generated"
    assert body["verified"] is False
    assert isinstance(body["disclaimer"], str) and body["disclaimer"]
    assert "Research use only" in body["disclaimer"]


def test_feature_extraction_does_not_report_success_when_offline(
    client, mock_measurements
):
    resp = client.post(
        "/api/ai/imaging/extract-features",
        json={"study_id": 1},
    )
    assert resp.status_code == 503, resp.text
    assert "features" not in resp.json()


def test_response_assessment_carries_provenance(client, mock_ollama, mock_measurements):
    resp = client.post(
        "/api/ai/imaging/response",
        json={
            "patient_id": 1,
            "baseline_study_id": 1,
            "current_study_id": 2,
            "criteria": "recist",
        },
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["data_source"] == "rule_based"
    assert body["verified"] is False
    assert body["disclaimer"]
    # A volume cannot masquerade as a diameter. The model's malformed
    # response does not supply a confidence value either.
    assert body["response_category"] == "NE"
    assert body["ai_analysis"] is None
    mock_measurements.assert_any_await(1, 1)
    mock_measurements.assert_any_await(2, 1)


@pytest.mark.parametrize(
    "endpoint, params",
    [
        ("volume", {"study_id": 1, "measurement_type": "tumor_volume"}),
        ("extract-features", {"study_id": 1}),
        (
            "response",
            {
                "patient_id": 1,
                "baseline_study_id": 1,
                "current_study_id": 2,
                "criteria": "recist",
            },
        ),
    ],
)
def test_empty_studies_do_not_invoke_the_model(
    client, mock_no_measurements, mock_ollama, endpoint, params
):
    resp = client.post(f"/api/ai/imaging/{endpoint}", json=params)
    assert resp.status_code == 422
    mock_ollama.assert_not_called()


def test_volume_uses_latest_compatible_input_per_field(client, mock_measurements):
    mock_measurements.return_value.extend(
        [
            {
                "measurement_type": "tumor_volume",
                "unit": "mm³",
                "value_numeric": "1500",
            },
            {"measurement_type": "organ_volume", "unit": "ml", "value_numeric": 19},
            {
                "measurement_type": "tumor_volume",
                "unit": "cm3",
                "value_numeric": 20,
                "source_type": "ai_extraction",
            },
            {"measurement_type": "tumor_volume", "unit": "mm", "value_numeric": 4},
            {"measurement_type": "tumor_volume", "unit": "ml", "value_numeric": -1},
            {
                "measurement_type": "longest_diameter",
                "unit": "cm",
                "value_numeric": 2.2,
            },
            {
                "measurement_type": "longest_diameter",
                "unit": "mm",
                "value_numeric": "NaN",
            },
            {
                "measurement_type": "perpendicular_diameter",
                "unit": "mm",
                "value_numeric": 7,
            },
        ]
    )
    for row in mock_measurements.return_value[1:]:
        row["measured_at"] = "2025-02-01 00:00:00"
    url = "/api/ai/imaging/volume"
    result = client.post(
        url, json={"study_id": 1, "measurement_type": "tumor_volume"}
    ).json()
    assert result["source_date"] == "2025-02-01"
    assert result["volume_cm3"] == 1.5
    assert result["longest_diameter_mm"] == 22
    assert result["perpendicular_diameter_mm"] == 7
    assert result["measurement_count"] == 3
    organ = client.post(
        url, json={"study_id": 1, "measurement_type": "organ_volume"}
    ).json()
    assert organ["volume_cm3"] == 19
    assert organ["longest_diameter_mm"] is None
    assert organ["measurement_count"] == 1


def test_imaging_storage_failure_is_distinct_from_no_data(client, mock_ollama):
    from sqlalchemy.exc import SQLAlchemyError

    with patch(
        "app.routers.imaging.get_engine",
        side_effect=SQLAlchemyError("connection details"),
    ):
        response = client.post(
            "/api/ai/imaging/volume",
            json={"study_id": 1, "measurement_type": "tumor_volume"},
        )
    assert response.status_code == 503
    assert "connection details" not in response.text
    mock_ollama.assert_not_called()


@pytest.mark.parametrize("date", [None, "2020-01-01", "2020-01-02"])
def test_response_needs_a_later_dated_comparison(client, mock_measurements, date):
    row = {
        "measurement_type": "RECIST",
        "unit": "mm",
        "value_numeric": 12,
        "target_lesion": True,
    }
    mock_measurements.side_effect = [
        [dict(row, study_date="2020-01-02")],
        [dict(row, study_date=date)],
    ]
    response = client.post(
        "/api/ai/imaging/response",
        json={
            "patient_id": 1,
            "baseline_study_id": 2,
            "current_study_id": 3,
            "criteria": "recist",
        },
    )
    assert response.status_code == 200
    assert response.json()["response_category"] == "NE"
    assert "dated after" in response.json()["rationale"]
    assert response.json()["percent_change"] is None


def test_volume_explains_ambiguous_patient_records_and_returns_source_metadata(
    client, mock_measurements
):
    url = "/api/ai/imaging/volume"
    request = {"study_id": 1, "measurement_type": "tumor_volume"}
    first = mock_measurements.return_value[0]
    first.update(target_lesion_number=1, body_site="Chest", laterality="Left")
    good = client.post(url, json=request)
    assert good.status_code == 200
    assert good.json()["source_target"] == 1
    assert good.json()["source_site"] == "chest"
    assert good.json()["source_side"] == "left"
    mock_measurements.return_value.append(dict(first, target_lesion_number=2))
    bad = client.post(url, json=request)
    assert bad.status_code == 422
    assert "more than one lesion" in bad.json()["detail"]
