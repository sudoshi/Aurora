"""Rule-based comparison of target lesion diameters between two imaging studies.

Only the RECIST arithmetic is implemented. Anything the recorded measurements
cannot support is reported as not evaluable (NE), without sums or percentages.
No model is called. Keep in step with ImagingResponseAssessmentService.php.
"""

from decimal import Decimal, InvalidOperation
from enum import Enum
from math import isfinite
from typing import Any

Measurement = dict[str, Any]
LesionKey = tuple[str, ...]


class ResponseCategory(str, Enum):
    CR = "CR"  # Complete Response
    PR = "PR"  # Partial Response
    SD = "SD"  # Stable Disease
    PD = "PD"  # Progressive Disease
    NE = "NE"  # Not Evaluable


class InsufficientEvidence(ValueError):
    """The recorded measurements do not support a comparison."""


def _targets(measurements: list[Measurement]) -> list[Measurement]:
    """Target lesions someone recorded. Model output is not evidence."""
    return [
        m
        for m in measurements
        if m.get("target_lesion") and m.get("source_type") != "ai_extraction"
    ]


def _text(value: Any) -> str:
    return " ".join(str(value).lower().split()) if value is not None else ""


def _length(measurement: Measurement) -> Decimal:
    if _text(measurement.get("unit")) != "mm":
        raise InsufficientEvidence("A target lesion is not recorded in mm.")
    if _text(measurement.get("measurement_type")) == "perpendicular_diameter":
        raise InsufficientEvidence("A target lesion has no longest diameter.")
    value = measurement.get("value_numeric")
    try:
        # Through text, so 9.8 is exactly 9.8 when compared with a threshold.
        length = Decimal("NaN") if isinstance(value, bool) else Decimal(str(value))
    except InvalidOperation:
        length = Decimal("NaN")
    if not length.is_finite() or length < 0 or not isfinite(float(length)):
        raise InsufficientEvidence("A target lesion has no usable measurement.")
    return length


def _key(measurement: Measurement) -> LesionKey:
    """What identifies a lesion: its number, otherwise how it was labelled."""
    number = measurement.get("target_lesion_number")
    if number is not None:
        return ("number", _text(number))
    kind = _text(measurement.get("measurement_type"))
    name = _text(measurement.get("measurement_name"))
    return (
        "label",
        kind,
        "" if name == kind else name,  # the name defaults to the type
        _text(measurement.get("body_site")),
        _text(measurement.get("laterality")),
    )


def _lesions(measurements: list[Measurement], study: str) -> dict[LesionKey, Any]:
    targets = _targets(measurements)
    if not targets:
        raise InsufficientEvidence(f"The {study} study has no target lesions.")
    lesions = {_key(m): m for m in targets}
    if len(lesions) != len(targets):
        raise InsufficientEvidence(
            f"Target lesions in the {study} study cannot be told apart."
        )
    return lesions


def _comparable_sums(
    baseline: list[Measurement], current: list[Measurement]
) -> tuple[Decimal, Decimal]:
    before, after = _lesions(baseline, "baseline"), _lesions(current, "current")
    if before.keys() != after.keys():
        raise InsufficientEvidence("The two studies do not list the same lesions.")
    for key, lesion in before.items():
        for field in ("body_site", "laterality"):
            sites = _text(lesion.get(field)), _text(after[key].get(field))
            if all(sites) and sites[0] != sites[1]:
                raise InsufficientEvidence(
                    "A lesion is recorded at different sites in the two studies."
                )
    baseline_sum = sum((_length(m) for m in before.values()), Decimal(0))
    current_sum = sum((_length(m) for m in after.values()), Decimal(0))
    if baseline_sum == 0:
        raise InsufficientEvidence("The baseline sum is zero.")
    return baseline_sum, current_sum


def _recist_category(baseline: Decimal, current: Decimal) -> ResponseCategory:
    """Target lesion sums only, compared with baseline rather than the nadir."""
    if current == 0:
        return ResponseCategory.CR
    if current * 10 <= baseline * 7:  # at least 30% smaller
        return ResponseCategory.PR
    # At least 20% and 5 mm larger
    if current * 10 >= baseline * 12 and current - baseline >= 5:
        return ResponseCategory.PD
    return ResponseCategory.SD


async def assess_response(
    patient_id: int,
    baseline_study_id: int,
    current_study_id: int,
    criteria: str,
    baseline_measurements: list[Measurement],
    current_measurements: list[Measurement],
) -> dict[str, Any]:
    """Compare two studies, or say why they cannot be compared."""
    category = ResponseCategory.NE
    baseline_sum = current_sum = percent_change = None

    try:
        if _text(criteria) != "recist":
            raise InsufficientEvidence("Only RECIST can be calculated.")
        if baseline_measurements and current_measurements:
            first = baseline_measurements[0]
            last = current_measurements[0]
            if "study_date" in first or "study_date" in last:
                start, end = first.get("study_date"), last.get("study_date")
                if not start or not end or end <= start:
                    raise InsufficientEvidence(
                        "The current study is not dated after the baseline."
                    )
        before, after = _comparable_sums(baseline_measurements, current_measurements)
        change = float((after - before) / before * 100)
        if not isfinite(change):
            raise InsufficientEvidence("The change is too large to calculate.")
        category = _recist_category(before, after)
        baseline_sum, current_sum = float(before), float(after)
        percent_change = round(change, 2)
        rationale = (
            "Target lesion sums compared with baseline. The nadir, other lesions "
            "and new lesions are not assessed."
        )
    except InsufficientEvidence as reason:
        rationale = f"Not evaluable: {reason}"

    return {
        "patient_id": patient_id,
        "baseline_study_id": baseline_study_id,
        "current_study_id": current_study_id,
        "criteria": criteria.strip().upper(),
        "response_category": category.value,
        "percent_change": percent_change,
        "rationale": rationale,
        "measurements_comparison": {
            "baseline_sum_diameters": baseline_sum,
            "current_sum_diameters": current_sum,
            "baseline_target_count": len(_targets(baseline_measurements)),
            "current_target_count": len(_targets(current_measurements)),
        },
        "ai_analysis": None,  # kept for API compatibility; never model-generated
    }
