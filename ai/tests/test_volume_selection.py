"""Which recorded volume and diameters the volume service reports.

Made-up numbers; software behaviour only, not clinical guidance.
"""

import pytest

from app.services.volumetric_service import compute_volume

DAY1, DAY2 = "2026-01-01 09:00:00", "2026-02-01 09:00:00"


def record(kind, value, unit, day=DAY1, **extra):
    return {
        "measurement_type": kind,
        "value_numeric": value,
        "unit": unit,
        "measured_at": day,
        **extra,
    }


def vol(value, day=DAY1, **extra):
    return record("tumor_volume", value, "cm3", day, **extra)


def longest(value, day=DAY1, **extra):
    return record("longest_diameter", value, "mm", day, **extra)


def perp(value, day=DAY1, **extra):
    return record("perpendicular_diameter", value, "mm", day, **extra)


def organ(value, **extra):
    return record("organ_volume", value, "ml", **extra)


async def read(*rows, kind="tumor_volume"):
    result = await compute_volume(5, kind, list(rows))
    values = (
        result["volume_cm3"],
        result["longest_diameter_mm"],
        result["perpendicular_diameter_mm"],
    )
    # The PHP caller rejects a count that is not the number of values returned
    assert result["measurement_count"] == sum(v is not None for v in values)
    return values, result["interpretation"]


@pytest.mark.parametrize(
    ("rows", "expected"),
    [
        ([vol(4)], (4, None, None)),
        ([longest(20)], (None, 20, None)),
        ([perp(9)], (None, None, 9)),
        ([vol(4), longest(20), perp(9)], (4, 20, 9)),
        ([perp(9), longest(20), vol(4)], (4, 20, 9)),
        ([vol(4, None), longest(20, None)], (4, 20, None)),
        ([vol(4), longest(20, "2026-01-01T17:30:00")], (4, 20, None)),
        ([vol(4), vol(4)], (4, None, None)),
    ],
)
async def test_one_set_of_measurements_is_reported_whole(rows, expected):
    values, note = await read(*rows)
    assert values == expected
    assert note.startswith("Normalized recorded measurements. No image")


@pytest.mark.parametrize("reverse", [False, True])
async def test_the_latest_date_is_used_whatever_the_order(reverse):
    rows = [vol(4), longest(20), perp(9), vol(6, DAY2), longest(25, DAY2)]
    if reverse:
        rows.reverse()
    # The perpendicular diameter exists only for the earlier date
    assert (await read(*rows))[0] == (6, 25, None)


@pytest.mark.parametrize("day", [DAY2, None])
async def test_a_diameter_from_another_date_is_left_out(day):
    values, note = await read(vol(4), longest(20, day))
    assert values == (4, None, None)
    assert "left out" in note


ONE, TWO = {"target_lesion_number": 1}, {"target_lesion_number": 2}


@pytest.mark.parametrize(
    ("a", "b"),
    [
        (ONE, TWO),
        (ONE, {}),
        ({"body_site": "Liver"}, {"body_site": "Lung"}),
        ({"body_site": "Liver"}, {}),
        ({"laterality": "left"}, {"laterality": "right"}),
        ({"measurement_name": "RUL mass"}, {"measurement_name": "Adrenal mass"}),
        ({"measurement_name": "Lesion 1"}, {"measurement_name": "Lesion 2"}),
        (ONE | {"body_site": "Liver"}, ONE | {"body_site": "Lung"}),
        (ONE | {"laterality": "left"}, ONE | {"laterality": "right"}),
    ],
    ids=str,
)
async def test_lesions_are_never_mixed(a, b):
    # Two volumes: there is no telling which one was asked for
    for day in (DAY1, DAY2):
        values, note = await read(vol(4, **a), vol(4, day, **b), longest(20, **a))
        assert values == (None, None, None)
        assert "more than one lesion or organ" in note
    # One volume: the other lesion's diameter is not attached to it
    values, note = await read(vol(4, **a), longest(20, **b))
    assert values == (4, None, None)
    assert "left out" in note


@pytest.mark.parametrize(
    ("a", "b"),
    [
        (ONE, ONE | {"body_site": "Liver"}),
        ({"body_site": "Liver"}, {"body_site": " liver "}),
        # Names that only say what was measured, as the app fills them in
        ({"measurement_name": "tumor_volume"}, {"measurement_name": None}),
        (
            {"measurement_name": "Tumor volume"},
            {"measurement_name": "Target Lesion Longest Diameter"},
        ),
        (
            {"measurement_name": "Target Lesion 1"},
            {"measurement_name": "Target Lesion 1 (perp)"},
        ),
        (
            {"measurement_name": "RUL mass volume"},
            {"measurement_name": "RUL mass, longest diameter"},
        ),
    ],
    ids=str,
)
async def test_records_of_one_lesion_belong_together(a, b):
    assert (await read(vol(4, **a), longest(20, **b)))[0] == (4, 20, None)


async def test_only_the_measured_lesions_diameters_are_attached():
    rows = [vol(4, **TWO), longest(30, **ONE), longest(20, **TWO), perp(9, **TWO)]
    assert (await read(*rows))[0] == (4, 20, 9)


@pytest.mark.parametrize(
    ("rows", "reason"),
    [
        ([vol(4), vol(6)], "Several different values"),
        ([vol(4), vol(6, "2026-01-01 10:00:00")], "Several different values"),
        ([vol(4, None), vol(6, None)], "Several different values"),
        ([vol(4), vol(6, None)], "no date"),
        ([vol(4), vol(6, "not a date")], "no date"),
        ([longest(20), longest(25)], "Several different values"),
    ],
)
async def test_an_ambiguous_record_reports_nothing(rows, reason):
    values, note = await read(*rows, perp(9))
    assert values == (None, None, None)
    assert note.startswith("No values reported.") and reason in note


async def test_an_ambiguous_diameter_does_not_hide_the_volume():
    values, note = await read(vol(4), longest(20), longest(25), perp(9))
    assert values == (4, None, 9)
    assert "left out" in note


@pytest.mark.parametrize(
    ("a", "b"),
    [
        ({"measurement_name": "Liver volume"}, {"measurement_name": "Spleen volume"}),
        ({"body_site": "liver"}, {"body_site": "spleen"}),
        (
            {"body_site": "kidney", "laterality": "left"},
            {"body_site": "kidney", "laterality": "right"},
        ),
    ],
)
async def test_organs_are_never_mixed(a, b):
    assert (await read(organ(150, **a), organ(150, **b), kind="organ_volume"))[0] == (
        None,
        None,
        None,
    )
    assert (await read(organ(150, **a), vol(4, **b), kind="organ_volume"))[0] == (
        150,
        None,
        None,
    )
