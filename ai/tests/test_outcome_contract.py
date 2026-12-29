"""Contract tests for the outcome sub-scores.

The real SQL runs on in-memory SQLite. Tables carry the column names from Aurora's
migrations and hold synthetic rows only. A score that the data cannot support is None.
"""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date
from typing import Any

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.services import outcome_computer
from app.services.outcome_computer import compute_outcome

PATIENT, OTHER = 1, 2
SCORES = {
    "tumor_response",
    "treatment_tolerance",
    "lab_trajectory",
    "disease_stability",
    "care_intensity",
    "composite",
}

TABLES = {
    "imaging_studies": "id INTEGER PRIMARY KEY, patient_id INTEGER, study_date DATE",
    "imaging_measurements": "imaging_study_id INTEGER, measurement_type TEXT, value_numeric NUMERIC",
    "imaging_segmentations": "imaging_study_id INTEGER, volume_mm3 NUMERIC",
    "imaging_response_assessments": "patient_id INTEGER, criteria_type TEXT, response_category TEXT, is_confirmed BOOLEAN, assessed_by INTEGER, source_type TEXT",
    "drug_eras": "patient_id INTEGER, drug_name TEXT, era_start DATE, era_end DATE,"
    " gap_days INTEGER",
    "measurements": "patient_id INTEGER, measurement_name TEXT, value_numeric NUMERIC,"
    " reference_range_low NUMERIC, reference_range_high NUMERIC, measured_at TEXT",
    "conditions": "patient_id INTEGER, status TEXT",
    "visits": "patient_id INTEGER, visit_type TEXT",
}


class Clinic:
    """A synthetic clinical schema."""

    def __init__(self) -> None:
        # Return DATE columns as dates, as PostgreSQL does.
        sqlite3.register_converter("DATE", lambda raw: date.fromisoformat(raw.decode()))
        self.engine = create_engine(
            "sqlite://",
            poolclass=StaticPool,
            connect_args={"detect_types": sqlite3.PARSE_DECLTYPES},
        )
        with self.engine.begin() as conn:
            conn.execute(text("ATTACH ':memory:' AS clinical"))
            for name, columns in TABLES.items():
                conn.execute(text(f"CREATE TABLE clinical.{name} ({columns})"))

    def add(self, table: str, patient_id: int = PATIENT, **values: Any) -> None:
        row = {"patient_id": patient_id, **values}
        names = ", ".join(row)
        places = ", ".join(f":{name}" for name in row)
        with self.engine.begin() as conn:
            conn.execute(
                text(f"INSERT INTO clinical.{table} ({names}) VALUES ({places})"), row
            )

    def drop(self, table: str) -> None:
        with self.engine.begin() as conn:
            conn.execute(text(f"DROP TABLE clinical.{table}"))

    def assess(self, category: str, criteria: str = "recist") -> None:
        self.add(
            "imaging_response_assessments",
            criteria_type=criteria,
            response_category=category,
            is_confirmed=True,
            assessed_by=5,
            source_type="manual",
        )

    def lab(
        self,
        value: float,
        low: float | None = 1,
        high: float | None = 2,
        at: str | None = "2026-01-01",
    ) -> None:
        self.add(
            "measurements",
            measurement_name="synthetic",
            value_numeric=value,
            reference_range_low=low,
            reference_range_high=high,
            measured_at=at,
        )


@pytest.fixture
def clinic(monkeypatch: pytest.MonkeyPatch) -> Iterator[Clinic]:
    clinic = Clinic()

    @contextmanager
    def session() -> Iterator[Session]:
        with Session(clinic.engine) as opened:
            yield opened

    monkeypatch.setattr(outcome_computer, "get_session", session)
    try:
        yield clinic
    finally:
        clinic.engine.dispose()


def test_a_patient_without_data_has_no_scores(clinic: Clinic) -> None:
    clinic.add("conditions", OTHER, status="resolved")
    clinic.add("visits", OTHER, visit_type="outpatient")
    assert compute_outcome(PATIENT) == dict.fromkeys(SCORES)


# ── Tumor response ───────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("category", "score"), [("CR", 1.0), ("PR", 0.75), ("SD", 0.5), ("PD", 0.0)]
)
def test_tumor_response_follows_the_recorded_category(
    clinic: Clinic, category: str, score: float
) -> None:
    clinic.assess(category)
    assert compute_outcome(PATIENT)["tumor_response"] == score


def test_best_recist_response_is_used(clinic: Clinic) -> None:
    clinic.assess("PD")
    clinic.assess("pr ", criteria="RECIST 1.1")
    clinic.assess("SD")
    assert compute_outcome(PATIENT)["tumor_response"] == 0.75


def test_lesion_sizes_are_not_a_response(clinic: Clinic) -> None:
    """A RECIST measurement is a diameter in mm. It used to score as a complete response."""
    with clinic.engine.begin() as conn:
        conn.execute(
            text("INSERT INTO clinical.imaging_studies VALUES (1, 1, '2026-01-01')")
        )
        conn.execute(
            text("INSERT INTO clinical.imaging_measurements VALUES (1, 'RECIST', 42)")
        )
    scores = compute_outcome(PATIENT)
    assert scores["tumor_response"] is None
    assert scores["composite"] is None


def test_imaging_without_an_assessment_is_not_progression(clinic: Clinic) -> None:
    """It used to score 0.0, the same as progressive disease."""
    with clinic.engine.begin() as conn:
        conn.execute(
            text("INSERT INTO clinical.imaging_studies VALUES (1, 1, '2026-01-01')")
        )
    assert compute_outcome(PATIENT)["tumor_response"] is None


@pytest.mark.parametrize(
    ("category", "criteria"), [("NE", "recist"), ("other", "recist"), ("CR", "lugano")]
)
def test_assessments_without_a_recist_response_are_ignored(
    clinic: Clinic, category: str, criteria: str
) -> None:
    clinic.assess(category, criteria)
    assert compute_outcome(PATIENT)["tumor_response"] is None
    clinic.assess("PD")
    assert compute_outcome(PATIENT)["tumor_response"] == 0.0


# ── Treatment tolerance ──────────────────────────────────────────────────────


def test_tolerance_averages_finished_eras(clinic: Clinic) -> None:
    for start, end in (
        ("2026-01-01", "2026-04-01"),  # 90 days: 0.5
        ("2025-01-01", "2026-01-01"),  # capped at 1
        ("2026-01-01", None),
    ):
        clinic.add("drug_eras", drug_name="synthetic", era_start=start, era_end=end)
    assert compute_outcome(PATIENT)["treatment_tolerance"] == 0.75


def test_eras_that_are_open_or_end_before_they_start_give_no_score(
    clinic: Clinic,
) -> None:
    clinic.add("drug_eras", drug_name="open", era_start="2026-01-01", era_end=None)
    clinic.add(
        "drug_eras", drug_name="wrong", era_start="2026-06-01", era_end="2026-01-01"
    )
    assert compute_outcome(PATIENT)["treatment_tolerance"] is None
    clinic.add(
        "drug_eras", drug_name="one day", era_start="2026-01-01", era_end="2026-01-01"
    )
    assert compute_outcome(PATIENT)["treatment_tolerance"] == 0.0


# ── Labs ─────────────────────────────────────────────────────────────────────


def test_labs_score_the_share_inside_an_inclusive_range(clinic: Clinic) -> None:
    for value in (1, 2, 2.01, 0.99):
        clinic.lab(value)
    clinic.lab(9, low=None)
    clinic.lab(9, high=None)
    assert compute_outcome(PATIENT)["lab_trajectory"] == 0.5


def test_labs_without_reference_ranges_give_no_score(clinic: Clinic) -> None:
    """They used to score 0.5."""
    clinic.lab(9, low=None, high=None)
    assert compute_outcome(PATIENT)["lab_trajectory"] is None


def test_only_the_latest_twenty_labs_count_and_undated_ones_come_last(
    clinic: Clinic,
) -> None:
    for day in range(1, 21):
        clinic.lab(1.5, at=f"2026-02-{day:02d}")
    for _ in range(5):
        clinic.lab(9, at="2026-01-01")
        clinic.lab(9, at=None)
    assert compute_outcome(PATIENT)["lab_trajectory"] == 1.0


# ── Conditions and visits ────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("statuses", "score"),
    [
        (["active"], 0.0),
        (["resolved"], 1.0),
        (["active", "resolved", "chronic", "chronic"], 0.5),
    ],
)
def test_stability_counts_condition_statuses(
    clinic: Clinic, statuses: list[str], score: float
) -> None:
    for status in statuses:
        clinic.add("conditions", status=status)
    assert compute_outcome(PATIENT)["disease_stability"] == score


@pytest.mark.parametrize(
    ("visits", "score"),
    [
        (["outpatient"], 0.95),
        (["emergency", "inpatient", "outpatient", "telehealth"], 0.45),
        (["emergency"] * 4, 0.0),
    ],
)
def test_care_intensity_weighs_visit_types(
    clinic: Clinic, visits: list[str], score: float
) -> None:
    for visit_type in visits:
        clinic.add("visits", visit_type=visit_type)
    assert compute_outcome(PATIENT)["care_intensity"] == score


def test_visits_of_unweighted_types_only_give_no_score(clinic: Clinic) -> None:
    """They used to score 1.0, the best possible value."""
    clinic.add("visits", visit_type="telehealth")
    clinic.add("visits", visit_type="outpatient_procedure")
    assert compute_outcome(PATIENT)["care_intensity"] is None


# ── Composite and failures ───────────────────────────────────────────────────


def test_composite_weighs_only_the_available_scores(clinic: Clinic) -> None:
    clinic.assess("PR")
    clinic.add("conditions", status="active")
    scores = compute_outcome(PATIENT)
    assert set(scores) == SCORES
    assert scores["lab_trajectory"] is None
    assert scores["composite"] == 0.5  # 0.75 * 0.30 / 0.45 + 0 * 0.15 / 0.45


def test_all_five_scores_combine_with_their_weights(clinic: Clinic) -> None:
    clinic.assess("PR")
    clinic.add("drug_eras", drug_name="a", era_start="2026-01-01", era_end="2026-04-01")
    clinic.lab(1.5)
    clinic.add("conditions", status="active")
    clinic.add("visits", visit_type="outpatient")
    # 0.75 * 0.30 + 0.5 * 0.20 + 1 * 0.20 + 0 * 0.15 + 0.95 * 0.15
    assert compute_outcome(PATIENT)["composite"] == 0.6675


@pytest.mark.parametrize(
    "table",
    [
        "imaging_response_assessments",
        "drug_eras",
        "measurements",
        "conditions",
        "visits",
    ],
)
def test_a_failed_query_is_an_error_and_not_a_missing_score(
    clinic: Clinic, table: str
) -> None:
    clinic.drop(table)
    with pytest.raises(OperationalError):
        compute_outcome(PATIENT)


def test_unconfirmed_assessments_are_excluded(clinic: Clinic) -> None:
    clinic.add(
        "imaging_response_assessments",
        criteria_type="recist",
        response_category="CR",
        is_confirmed=False,
    )
    clinic.assess("PR", criteria="recist-unverified")
    assert compute_outcome(PATIENT)["tumor_response"] is None
    clinic.assess("PD")
    assert compute_outcome(PATIENT)["tumor_response"] == 0.0


@pytest.mark.parametrize(
    ("source", "assessor"), [("computed", 7), ("manual", None), (None, 7)]
)
def test_tumor_outcome_excludes_unattributed_and_automatic_assessments(
    clinic, source, assessor
):
    clinic.add(
        "imaging_response_assessments",
        criteria_type="RECIST",
        response_category="CR",
        is_confirmed=True,
        assessed_by=assessor,
        source_type=source,
    )
    assert compute_outcome(PATIENT)["tumor_response"] is None
