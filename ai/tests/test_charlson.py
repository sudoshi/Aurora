"""Charlson index: whole-word matching and the hierarchy between paired categories."""

import pytest

from app.services.prognostic_scorer import calculate_charlson


@pytest.mark.parametrize(
    "condition", ["Iron deficiency anemia", "Obstructive sleep apnea", "Hyperemia"]
)
def test_short_terms_match_whole_words_only(condition: str) -> None:
    assert calculate_charlson([condition]).value == 0


def test_hearing_aids_are_not_the_disease() -> None:
    assert calculate_charlson(["Bilateral hearing aids"]).value == 0
    assert calculate_charlson(["AIDS"]).value == 6


def test_a_blood_cancer_counts_beside_a_metastatic_tumor() -> None:
    conditions = ["Metastatic breast cancer", "Chronic lymphocytic leukemia"]
    assert calculate_charlson(conditions).value == 8


def test_dementia_is_not_also_a_stroke() -> None:
    assert calculate_charlson(["Vascular dementia"]).value == 1


@pytest.mark.parametrize(
    ("conditions", "expected"),
    [
        (["Diabetes with complications"], 2),
        (["Metastatic cancer"], 6),
        (["Chronic hepatitis", "Cirrhosis"], 3),
        (["Type 2 diabetes mellitus", "Heart failure"], 2),
    ],
)
def test_severe_category_replaces_the_mild_one(
    conditions: list[str], expected: int
) -> None:
    assert calculate_charlson(conditions).value == expected
