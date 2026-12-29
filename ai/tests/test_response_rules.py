"""Software behaviour of the response assessment and volumetric services.

These tests describe what the code computes, using made-up numbers. They are not
clinical guidance and do not endorse any rule or threshold.
"""

from math import isfinite

import httpx
import pytest

from app.services.response_assessment import assess_response
from app.services.volumetric_service import compute_volume


@pytest.fixture(autouse=True)
def model_calls(monkeypatch):
    """Every attempt to open an HTTP client. No test expects one."""
    calls = []

    def refuse(*args, **kwargs):
        calls.append(kwargs)
        raise AssertionError("the service tried to make a network call")

    monkeypatch.setattr(httpx, "AsyncClient", refuse)
    monkeypatch.setattr(httpx, "Client", refuse)
    yield calls
    assert calls == []


def lesion(value, **changes):
    return {"target_lesion": True, "value_numeric": value, "unit": "mm", **changes}


async def assess(baseline, current, criteria="recist"):
    return await assess_response(1, 10, 20, criteria, baseline, current)


async def outcome(baseline, current, criteria="recist"):
    result = await assess(baseline, current, criteria)
    return result["response_category"], result["percent_change"]


async def assert_not_evaluable(baseline, current, criteria="recist"):
    result = await assess(baseline, current, criteria)
    sums = result["measurements_comparison"]
    assert result["response_category"] == "NE"
    assert result["percent_change"] is None
    assert sums["baseline_sum_diameters"] is None
    assert sums["current_sum_diameters"] is None
    assert result["rationale"].startswith("Not evaluable: ")


# --- Response categories ----------------------------------------------------


@pytest.mark.parametrize(
    ("baseline", "current", "category", "change"),
    [
        (100, 70.1, "SD", -29.9),
        (100, 70, "PR", -30.0),
        (100, 100, "SD", 0.0),
        (100, 119.9, "SD", 19.9),
        (100, 120, "PD", 20.0),
        (100, 0.1, "PR", -99.9),
        (100, 0, "CR", -100.0),
        (20, 24.9, "SD", 24.5),
        (20, 25, "PD", 25.0),
        (10, 14, "SD", 40.0),
        # Exactly on a threshold, but not in binary floating point
        (14, 9.8, "PR", -30.0),
        (29, 34.8, "PD", 20.0),
        # Rounds to -30.00 without reaching it
        (100, 70.004, "SD", -30.0),
    ],
)
async def test_category_on_each_side_of_the_coded_thresholds(
    baseline, current, category, change
):
    assert await outcome([lesion(baseline)], [lesion(current)]) == (category, change)


async def test_every_value_exactly_on_a_threshold_is_treated_alike():
    for tenths in range(10, 2000, 10):
        size = tenths / 10
        smaller, larger = round(size * 0.7, 1), round(size * 1.2, 1)
        assert (await outcome([lesion(size)], [lesion(smaller)]))[0] == "PR", size
        expected = "PD" if tenths >= 250 else "SD"
        assert (await outcome([lesion(size)], [lesion(larger)]))[0] == expected, size


async def test_only_target_lesions_are_summed():
    baseline = [
        lesion(10, target_lesion_number=1),
        lesion("30.5", target_lesion_number=2),
        lesion(999, target_lesion=False),
    ]
    current = [
        lesion(30.5, target_lesion_number=2),
        lesion(10, target_lesion_number=1),
        {"unit": "cm"},
    ]
    result = await assess(baseline, current)
    assert result["response_category"] == "SD"
    assert result["measurements_comparison"] == {
        "baseline_sum_diameters": 40.5,
        "current_sum_diameters": 40.5,
        "baseline_target_count": 2,
        "current_target_count": 2,
    }


async def test_the_result_identifies_its_inputs_and_rounds_the_change():
    result = await assess([lesion(3)], [lesion(4)], " Recist ")
    assert result["percent_change"] == 33.33
    assert (result["patient_id"], result["baseline_study_id"]) == (1, 10)
    assert result["current_study_id"] == 20
    assert result["criteria"] == "RECIST"
    assert result["ai_analysis"] is None
    assert "not assessed" in result["rationale"]


async def test_inputs_are_not_modified():
    baseline, current = [lesion(10)], [lesion(5)]
    await assess(baseline, current)
    assert (baseline, current) == ([lesion(10)], [lesion(5)])


# --- Not evaluable ----------------------------------------------------------


@pytest.mark.parametrize("criteria", ["lugano", "deauville", "rano", "unknown", ""])
async def test_recist_is_never_applied_under_another_name(criteria):
    await assert_not_evaluable([lesion(100)], [lesion(50)], criteria)


@pytest.mark.parametrize(
    "unusable",
    [
        [],
        [lesion(10, target_lesion=False)],
        [lesion(10, source_type="ai_extraction")],
        [lesion(10, unit="cm")],
        [lesion(10, unit="cm3")],
        [lesion(10, unit=None)],
        [lesion(10, measurement_type="perpendicular_diameter")],
        [{"target_lesion": True, "unit": "mm"}],
        *[
            [lesion(value)]
            for value in (
                None,
                "",
                "not measured",
                [10],
                True,
                -5,
                float("nan"),
                float("inf"),
                10**400,
            )
        ],
    ],
    ids=str,
)
async def test_an_unusable_study_is_not_evaluable_on_either_side(unusable):
    await assert_not_evaluable(unusable, [lesion(10)])
    await assert_not_evaluable([lesion(10)], unusable)


async def test_one_unusable_lesion_makes_the_whole_study_unusable():
    good = [lesion(10, target_lesion_number=1), lesion(10, target_lesion_number=2)]
    bad = [good[0], lesion(1, unit="cm", target_lesion_number=2)]
    await assert_not_evaluable(good, bad)


async def test_a_model_generated_row_does_not_change_the_result():
    extra = lesion(25, unit="cm3", source_type="ai_extraction")
    assert await outcome([lesion(10)], [lesion(10), extra]) == ("SD", 0.0)


@pytest.mark.parametrize("current", [0, 10])
async def test_a_zero_baseline_is_not_evaluable(current):
    await assert_not_evaluable([lesion(0)], [lesion(current)])


async def test_a_change_too_large_to_calculate_is_not_evaluable():
    await assert_not_evaluable([lesion(1e-300)], [lesion(1e300)])


# --- Which lesion is which --------------------------------------------------

ONE, TWO = {"target_lesion_number": 1}, {"target_lesion_number": 2}
LIVER, LUNG = {"body_site": "Liver"}, {"body_site": "Lung"}
LEFT, RIGHT = {"laterality": "left"}, {"laterality": "right"}


@pytest.mark.parametrize(
    ("before", "after"),
    [
        ([ONE, TWO], [ONE]),
        ([ONE], [ONE, TWO]),
        ([ONE], [TWO]),
        ([ONE], [{}]),
        ([ONE, ONE], [ONE, ONE]),
        ([{}, {}], [{}, {}]),
        ([LIVER], [LUNG]),
        ([LEFT], [RIGHT]),
        ([ONE | LIVER], [ONE | LUNG]),
        ([ONE | LEFT], [ONE | RIGHT]),
        ([{"measurement_type": "RUL mass"}], [{"measurement_type": "Adrenal"}]),
    ],
    ids=str,
)
async def test_lesions_that_do_not_correspond_are_not_evaluable(before, after):
    await assert_not_evaluable(
        [lesion(20, **m) for m in before], [lesion(20, **m) for m in after]
    )


@pytest.mark.parametrize(
    ("before", "after"),
    [
        ([{}], [{}]),
        ([ONE, TWO], [TWO, ONE]),
        ([LIVER, LUNG], [{"body_site": " lung"}, {"body_site": "LIVER"}]),
        ([ONE | LIVER], [ONE]),
        ([ONE | {"measurement_type": "RECIST"}], [ONE]),
        (
            [{"measurement_type": "RECIST"}],
            [{"measurement_type": "RECIST", "measurement_name": "RECIST"}],
        ),
    ],
    ids=str,
)
async def test_lesions_that_correspond_are_compared(before, after):
    result = await outcome(
        [lesion(20, **m) for m in before], [lesion(20, **m) for m in after]
    )
    assert result == ("SD", 0.0)


# --- Recorded volumes -------------------------------------------------------


def row(value, unit="cm3", kind="tumor_volume", **extra):
    return {"measurement_type": kind, "value_numeric": value, "unit": unit, **extra}


async def volume(*rows, kind="tumor_volume"):
    return await compute_volume(5, kind, list(rows))


@pytest.mark.parametrize(
    ("unit", "expected"),
    [("cm3", 2500), ("cm³", 2500), (" ML ", 2500), ("mm3", 2.5), ("mm³", 2.5)],
)
async def test_volume_units_are_normalised(unit, expected):
    result = await volume(row("2500", unit))
    assert result["volume_cm3"] == pytest.approx(expected)
    assert result["measurement_count"] == 1


@pytest.mark.parametrize(("unit", "expected"), [("mm", 12), ("CM", 120)])
async def test_diameters_are_normalised_but_never_become_a_volume(unit, expected):
    result = await volume(
        row(12, unit, "longest_diameter"), row(12, unit, "perpendicular_diameter")
    )
    assert result["longest_diameter_mm"] == expected
    assert result["perpendicular_diameter_mm"] == expected
    assert result["volume_cm3"] is None
    assert result["measurement_count"] == 2


@pytest.mark.parametrize(
    "bad",
    [
        row(9, None),
        row(9, "mm"),
        row(9, "litre"),
        row(None),
        row("not measured"),
        row([9]),
        row(-1),
        row(float("nan")),
        row(float("inf")),
        row(10**400),
        row(9, kind="organ_volume"),
        row(9, source_type="ai_extraction"),
        {"measurement_type": "tumor_volume", "unit": "cm3"},
        {},
    ],
)
async def test_an_unusable_row_is_ignored(bad):
    assert (await volume(bad))["volume_cm3"] is None
    assert (await volume(row(4), bad))["volume_cm3"] == 4


async def test_the_latest_dated_row_wins_and_zero_is_a_value():
    earlier = row(4, measured_at="2026-01-01")
    result = await volume(earlier, row(6, measured_at="2026-02-01"))
    assert result["volume_cm3"] == 6
    result = await volume(earlier, row(0, measured_at="2026-02-01"))
    assert result["volume_cm3"] == 0 and isfinite(result["volume_cm3"])
    assert result["measurement_count"] == 1


async def test_an_organ_volume_ignores_tumour_rows():
    result = await volume(
        row(9),
        row(9, "mm", "longest_diameter"),
        row(30, "ml", "organ_volume"),
        kind="organ_volume",
    )
    assert result["volume_cm3"] == 30
    assert result["longest_diameter_mm"] is None


async def test_no_rows_give_no_values():
    for rows in (None, []):
        result = await compute_volume(5, "tumor_volume", rows)
        assert result["study_id"] == 5 and result["measurement_count"] == 0
        assert result["volume_cm3"] is None
    assert "No image segmentation was performed" in result["interpretation"]
