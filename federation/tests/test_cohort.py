"""Disclosure-control tests for local aggregate computation."""

import json

import pytest

from cohort import (
    CohortSnapshot,
    CohortUnavailableError,
    JsonCohortProvider,
    QueryPayloadError,
    compute_aggregate,
    parse_payload,
)


def _patient(embedding=(1.0, 0.0), age=55, conditions=("Melanoma",), genomics=()):
    return {
        "embedding": list(embedding),
        "age": age,
        "conditions": list(conditions),
        "genomics": list(genomics),
    }


def _snapshot(patients):
    return CohortSnapshot.model_validate(
        {"embedding_model": "synthetic", "patients": patients}
    )


def _run(patients, payload, query_type="similarity", k=5):
    return compute_aggregate(
        _snapshot(patients),
        query_type,
        parse_payload(payload),
        k=k,
        similarity_threshold=0.7,
    )


def test_similarity_counts_only_patients_above_threshold():
    patients = [_patient()] * 10 + [_patient(embedding=(0.0, 1.0))] * 20
    result = _run(patients, {"embedding": [1.0, 0.0], "embedding_model": "synthetic"})
    assert not result.suppressed
    assert result.patient_count == 10
    assert result.mean_similarity == 1.0
    assert result.condition_counts == {"melanoma": 10}


def test_zero_and_few_matches_are_indistinguishable():
    none = _run([_patient(embedding=(0.0, 1.0))] * 10, {"embedding": [1.0, 0.0], "embedding_model": "synthetic"})
    few = _run([_patient()] * 4, {"embedding": [1.0, 0.0], "embedding_model": "synthetic"})
    assert few.suppressed
    assert none == few


def test_adding_one_patient_does_not_change_the_answer():
    query = {"embedding": [1.0, 0.0], "embedding_model": "synthetic"}
    assert _run([_patient()] * 11, query) == _run([_patient()] * 12, query)


def test_small_cells_are_dropped():
    patients = [_patient()] * 10 + [_patient(age=93, conditions=("Rare",))] * 4
    result = _run(patients, {}, "aggregate_stats")
    assert result.condition_counts == {"melanoma": 10}
    assert result.age_band_counts == {"50-59": 10}


def test_ages_over_89_share_one_band():
    patients = [_patient(age=91)] * 3 + [_patient(age=104)] * 3
    result = _run(patients, {}, "aggregate_stats")
    assert result.age_band_counts == {"90+": 5}


def test_k_cannot_be_configured_below_floor():
    assert _run([_patient()] * 4, {}, "aggregate_stats", k=1).suppressed


@pytest.mark.parametrize(
    "filters",
    [
        {"age_range": {"min": 40, "max": 60}},
        {"conditions": ["MELANOMA"]},
        {"genomics": ["BRAF V600E"]},
    ],
)
def test_filters_select_matching_patients(filters):
    patients = [_patient(genomics=("BRAF V600E",))] * 5
    patients += [_patient(age=None, conditions=("Asthma",))] * 10
    result = _run(patients, {"filters": filters}, "aggregate_stats")
    assert result.patient_count == 5
    assert result.condition_counts == {"melanoma": 5}


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"embedding": [1.0, 0.0]},
        {"embedding": [1.0, 0.0], "embedding_model": "other"},
        {"embedding": [0.0, 0.0], "embedding_model": "synthetic"},
        {"embedding": [1.0, 0.0, 0.0], "embedding_model": "synthetic"},
        {"embedding": [float("nan"), 1.0], "embedding_model": "synthetic"},
        {
            "embedding": [1.0, 0.0],
            "embedding_model": "synthetic",
            "filters": {"zip_code": "17822"},
        },
    ],
)
def test_bad_similarity_payloads_are_rejected(payload):
    with pytest.raises(QueryPayloadError):
        _run([_patient()] * 5, payload)


def test_snapshot_with_identifiers_is_rejected_without_echoing_them(tmp_path):
    path = tmp_path / "cohort.json"
    path.write_text(
        json.dumps(
            {"embedding_model": "m", "patients": [{**_patient(), "mrn": "SECRET-1"}]}
        )
    )
    with pytest.raises(CohortUnavailableError) as caught:
        JsonCohortProvider(str(path)).load()
    assert "SECRET-1" not in str(caught.value)


def test_snapshot_missing_or_mixed_dimensions_is_unavailable(tmp_path):
    with pytest.raises(CohortUnavailableError):
        JsonCohortProvider(str(tmp_path / "missing.json")).load()
    path = tmp_path / "mixed.json"
    patients = [_patient(), _patient(embedding=(1.0, 0.0, 0.0))]
    path.write_text(json.dumps({"embedding_model": "m", "patients": patients}))
    with pytest.raises(CohortUnavailableError):
        JsonCohortProvider(str(path)).load()
