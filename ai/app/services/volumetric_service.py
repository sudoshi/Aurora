"""Normalize existing measurements. A language model is never a numeric source."""

import re
from datetime import date
from math import isfinite
from typing import Any, NamedTuple

VOLUMES = {"cm3": 1.0, "cm³": 1.0, "ml": 1.0, "mm3": 0.001, "mm³": 0.001}
LENGTHS = {"mm": 1.0, "cm": 10.0}

# Words in a measurement's name that say what was measured, not which lesion.
_GENERIC = re.compile(
    r"\b(tumou?r|organ|volume|longest|perpendicular|perp|diameter|target|enhancing|lesion)\b"
)


class Reading(NamedTuple):
    """One usable record: its value in standard units, date and subject."""

    value: float
    day: date | None
    number: str
    label: str
    site: str
    side: str


def _text(value: Any) -> str:
    return " ".join(str(value).lower().split()) if value is not None else ""


def _normalized(measurement: dict[str, Any], scales: dict[str, float]) -> float | None:
    unit = str(measurement.get("unit") or "").strip().lower()
    if unit not in scales:
        return None
    try:
        value = float(measurement["value_numeric"]) * scales[unit]
    except (KeyError, ValueError, TypeError, OverflowError):
        return None
    return value if isfinite(value) and value >= 0 else None


def _day(value: Any) -> date | None:
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def _readings(
    rows: list[dict[str, Any]], kind: str, scales: dict[str, float]
) -> list[Reading]:
    readings = []
    for row in rows:
        if row.get("measurement_type") != kind:
            continue
        if row.get("source_type") == "ai_extraction":
            continue
        value = _normalized(row, scales)
        if value is None:
            continue
        name = _text(row.get("measurement_name")).replace("_", " ")
        readings.append(
            Reading(
                value=value,
                day=_day(row.get("measured_at")),
                number=_text(row.get("target_lesion_number")),
                label=" ".join(re.findall(r"\w+", _GENERIC.sub(" ", name))),
                site=_text(row.get("body_site")),
                side=_text(row.get("laterality")),
            )
        )
    return readings


def _same_subject(a: Reading, b: Reading) -> bool:
    """Whether two records describe one lesion or organ, as far as recorded."""
    if a.number or b.number:
        return a.number == b.number and all(
            not x or not y or x == y for x, y in ((a.site, b.site), (a.side, b.side))
        )
    return a[3:] == b[3:]  # label, site and side


def _select(readings: list[Reading]) -> Reading | str:
    """The latest record of a single subject, or why there is not one."""
    # A blank site can match either of two contradictory numbered rows.
    # Compare the entire set of nonblank descriptors in linear time.
    numbers = {row.number for row in readings}
    if (
        len(numbers) > 1
        or (
            readings[0].number
            and (
                len({r.site for r in readings if r.site}) > 1
                or len({r.side for r in readings if r.side}) > 1
            )
        )
        or (not readings[0].number and len({r[3:] for r in readings}) > 1)
    ):
        return "The records describe more than one lesion or organ."
    days = {r.day for r in readings}
    if None in days and len(days) > 1:
        return "Some records have no date, so the latest is unknown."
    latest = max((d for d in days if d is not None), default=None)
    current = [r for r in readings if r.day == latest]
    if len({r.value for r in current}) > 1:
        return "Several different values are recorded for the same date."
    return current[0]


async def compute_volume(
    study_id: int,
    measurement_type: str,
    measurements: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Read the latest recorded measurement of one lesion or organ.

    The first kind on record decides the date and the lesion: the requested
    volume, then the longest and the perpendicular diameter. If that kind is
    ambiguous nothing is reported. Other diameters are reported only for the
    same date and lesion. Units are converted; a volume is never estimated from
    a diameter, and previously extracted rows are not evidence.

    ``measurement_count`` is the number of values returned (0 to 3), not the
    number of records read.
    """
    kinds = [(measurement_type, "volume_cm3", VOLUMES)]
    if measurement_type == "tumor_volume":
        kinds += [
            ("longest_diameter", "longest_diameter_mm", LENGTHS),
            ("perpendicular_diameter", "perpendicular_diameter_mm", LENGTHS),
        ]

    anchor: Reading | None = None
    values: dict[str, float] = {}
    note = "Normalized recorded measurements."
    for kind, key, scales in kinds:
        readings = _readings(measurements or [], kind, scales)
        if not readings:
            continue
        if anchor is not None:
            reference = anchor
            related = [
                r
                for r in readings
                if r.day == reference.day and _same_subject(r, reference)
            ]
            selected = _select(related) if related else "Not the same lesion and date."
            if isinstance(selected, str):
                note = (
                    "Normalized recorded measurements. A diameter was left out "
                    "because it could not be matched to the same lesion and date."
                )
                continue
        else:
            selected = _select(readings)
            if isinstance(selected, str):
                note = f"No values reported. {selected}"
                break
            anchor = selected
        values[key] = selected.value

    return {
        "study_id": study_id,
        "measurement_type": measurement_type,
        "volume_cm3": values.get("volume_cm3"),
        "longest_diameter_mm": values.get("longest_diameter_mm"),
        "perpendicular_diameter_mm": values.get("perpendicular_diameter_mm"),
        "source_date": anchor.day.isoformat() if anchor and anchor.day else None,
        "source_target": int(anchor.number)
        if anchor and anchor.number.isdecimal()
        else None,
        "source_site": (anchor.site or None) if anchor else None,
        "source_side": (anchor.side or None) if anchor else None,
        "measurement_count": len(values),
        "interpretation": f"{note} No image segmentation was performed.",
    }
