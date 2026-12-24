"""Readings in, a simple trend out. Plain functions: no HTTP."""

from dataclasses import dataclass
from datetime import datetime
from typing import Literal

Direction = Literal["rising", "falling", "stable", "unknown"]

# The direction looks at the newest readings only: what happened years ago
# doesn't say where a value is going now.
RECENT = 3
# A smaller change than this is normal variation, not a trend.
STABLE_CHANGE = 0.05


@dataclass(frozen=True)
class Reading:
    time: datetime
    value: float
    unit: str
    low: float | None = None
    high: float | None = None


@dataclass(frozen=True)
class Trend:
    unit: str | None
    readings: list[Reading]
    skipped: int
    direction: Direction
    out_of_range: int
    summary: str


def find_trend(readings: list[Reading]) -> Trend:
    """Describe how a value changes. It never says what that means medically."""
    if not readings:
        return Trend(None, [], 0, "unknown", 0, "There are no readings yet.")

    ordered = sorted(readings, key=lambda reading: reading.time)
    # 6.0 mmol/L and 108 mg/dL can't be in one line of a chart. We keep the
    # unit of the newest reading and count the others.
    unit = ordered[-1].unit
    same_unit = [reading for reading in ordered if reading.unit == unit]
    direction = find_direction([reading.value for reading in same_unit])

    return Trend(
        unit=unit,
        readings=same_unit,
        skipped=len(ordered) - len(same_unit),
        direction=direction,
        out_of_range=sum(range_position(r) != "inside" for r in same_unit),
        summary=summarize(same_unit, direction),
    )


def find_direction(values: list[float]) -> Direction:
    """Compare the newest value with the one RECENT readings back."""
    if len(values) < 2:
        return "unknown"
    recent = values[-RECENT:]
    change = recent[-1] - recent[0]
    if abs(change) <= STABLE_CHANGE * abs(recent[0]):
        return "stable"
    return "rising" if change > 0 else "falling"


def range_position(reading: Reading) -> Literal["below", "inside", "above"]:
    """Without a range we can't say it is outside, so it counts as inside."""
    if reading.low is not None and reading.value < reading.low:
        return "below"
    if reading.high is not None and reading.value > reading.high:
        return "above"
    return "inside"


def summarize(readings: list[Reading], direction: Direction) -> str:
    latest = readings[-1]
    # :g leaves out a useless ".0": 108, not 108.0.
    latest_text = f"{latest.value:g} {latest.unit}"

    if direction == "unknown":
        text = f"There is one reading: {latest_text}."
    else:
        recent = readings[-RECENT:]
        verb = {
            "rising": "went up",
            "falling": "went down",
            "stable": "stayed about the same",
        }
        text = (
            f"Over the last {len(recent)} readings the value {verb[direction]}: "
            f"from {recent[0].value:g} to {latest_text}."
        )

    position = range_position(latest)
    if position != "inside":
        text += f" The latest reading is {position} its reference range."
    return text
