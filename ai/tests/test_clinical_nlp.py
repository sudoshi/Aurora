"""Negation scope and overlap handling of the regex entity extractor."""

import pytest

from app.services.clinical_nlp import ClinicalNlpService


def _find(text: str, term: str) -> list[bool]:
    result = ClinicalNlpService().extract_entities(text)
    return [e.negated for e in result.entities if e.text.lower() == term]


@pytest.mark.parametrize(
    ("text", "negated"),
    [
        ("No evidence of pneumonia.", True),
        ("Patient denies asthma", True),
        ("No fever overnight. Pneumonia confirmed on CT.", False),
        ("Denies chest pain but pneumonia is present.", False),
        ("Not on oxygen\nPneumonia, right lower lobe", False),
        ("CRP not above 0.5 with pneumonia", True),
        ("Denies any sig. history of pneumonia", True),
        ("No evidence of\nright-sided pneumonia", True),
        ("Not yet treated for pneumonia", True),
        ("Denies fever.\n- Pneumonia on CT", False),
        ("No effusion. Severe pneumonia present", False),
    ],
)
def test_negation_stays_inside_its_clause(text: str, negated: bool) -> None:
    term = "asthma" if "asthma" in text else "pneumonia"
    assert _find(text, term) == [negated]


def test_overlapping_matches_keep_the_longest() -> None:
    text = "Impression: Severe pneumonia with sepsis"
    result = ClinicalNlpService().extract_entities(text)
    diagnoses = [e.text for e in result.entities if e.label == "DIAGNOSIS"]
    assert diagnoses == ["Severe pneumonia with sepsis"]
