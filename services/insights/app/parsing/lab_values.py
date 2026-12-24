"""Report text in, results out. Plain functions: no HTTP, no files, no FHIR."""

import re
from dataclasses import dataclass, field
from datetime import date, datetime

from app.parsing.loinc_map import TEST_BY_ALIAS, LabTest, same_unit

# The longest name first, so "Hb A1c" is not read as "Hb".
_NAMES = "|".join(
    re.escape(alias) for alias in sorted(TEST_BY_ALIAS, key=len, reverse=True)
)
_NUMBER = r"\d{1,5}(?:\.\d{1,3})?"
_UNIT = r"[a-z%\u00b5\u03bc][^\s()\[\]]*"
_FLAG = r"(?:high|low|h|l|\*)"

# A known name at the start of the line, and not only a part of a longer word.
_STARTS_WITH_NAME = re.compile(rf"(?:{_NAMES})(?![a-z0-9])", re.IGNORECASE)

# The whole line must fit: name, number, unit, and maybe a range.
#   FBS   108   mg/dL   70 - 100
#   Total Cholesterol: 210 H mg/dL (Ref: < 200)
_RESULT_LINE = re.compile(
    rf"""
    (?P<name>{_NAMES})
    (?:\s*[:=]\s*|\s+-\s+|\s+)
    (?P<value>{_NUMBER}) \s*
    (?:{_FLAG}\s+)?
    (?P<unit>{_UNIT})
    (?:\s+{_FLAG})?
    (?:
        \s* [(\[]? \s*
        (?:(?:ref|reference|normal)(?:\s+range)?\.?\s*:?\s*)?
        (?:
            (?P<low>{_NUMBER}) \s* (?:-|\u2013|to) \s* (?P<high>{_NUMBER})
          | (?:<|up\s+to) \s* (?P<only_high>{_NUMBER})
          | > \s* (?P<only_low>{_NUMBER})
        )
        (?:\s*(?P<range_unit>{_UNIT}))?
        \s* [)\]]?
    )?
    """,
    re.IGNORECASE | re.VERBOSE,
)

# "WBC 7.2 10^3/uL": some text, a number and a unit. "Age 45 Years" is not.
_LOOKS_LIKE_RESULT = re.compile(
    r"[a-z].*\s\d[\d.,]*\s*(?:%|[^\s/]*/(?:[dmu\u00b5\u03bc]?l|cumm|mm3|hpf|hr|g)\b)",
    re.IGNORECASE,
)

# Longer lines are ordinary text. The pattern above gets slow on huge ones.
_MAX_RESULT_LENGTH = 200

# Only the day the sample was taken. A plain "Date:" may be the day of
# printing, and "Date of birth" is worse.
_COLLECTED = re.compile(
    r"""
    \bcollect(?:ed|ion)\b (?:\s*(?:on|at|date|time|and|&|/))* \s*:?\s*
    (
        \d{4}-\d{2}-\d{2}
      | \d{1,2}[/.-]\d{1,2}[/.-]\d{4}
      | \d{1,2}[\s-][a-z]{3}[\s-]\d{4}
    )
    (?!\d)
    """,
    re.IGNORECASE | re.VERBOSE,
)
# Day first, as in Bangladesh: 03/04/2026 is the 3rd of April.
_DATE_FORMATS = ("%Y-%m-%d", "%d-%m-%Y", "%d-%b-%Y")


@dataclass(frozen=True)
class LabValue:
    test: LabTest
    # The name as the report writes it.
    name: str
    value: float
    low: float | None = None
    high: float | None = None


@dataclass
class ParsedReport:
    collected_on: date | None = None
    values: list[LabValue] = field(default_factory=list)
    unmatched: list[str] = field(default_factory=list)


def parse_report(text: str) -> ParsedReport:
    """Read every line. What looks like a result but isn't clear is unmatched."""
    report = ParsedReport(collected_on=find_collection_date(text))
    for raw_line in text.splitlines():
        line = " ".join(raw_line.split())
        value = parse_line(line)
        if value:
            report.values.append(value)
        elif _looks_like_result(line):
            report.unmatched.append(line)
    return report


def parse_line(line: str) -> LabValue | None:
    """The result on this line, or None if any part of it is unclear."""
    # fullmatch: something we don't understand anywhere means "not sure".
    match = _RESULT_LINE.fullmatch(line)
    if not match:
        return None

    test = TEST_BY_ALIAS[match["name"].lower()]
    if not same_unit(test, match["unit"]):
        return None
    if match["range_unit"] and not same_unit(test, match["range_unit"]):
        return None

    low = _to_number(match["low"] or match["only_low"])
    high = _to_number(match["high"] or match["only_high"])
    if low is not None and high is not None and high < low:
        return None

    return LabValue(
        test=test,
        name=match["name"],
        value=float(match["value"]),
        low=low,
        high=high,
    )


def find_collection_date(text: str) -> date | None:
    """The day the sample was taken, or None if missing or not clear."""
    dates = {_to_date(found) for found in _COLLECTED.findall(text)}
    # Two different days: we can't know which result belongs to which.
    return dates.pop() if len(dates) == 1 else None


def _looks_like_result(line: str) -> bool:
    if _STARTS_WITH_NAME.match(line):
        return True
    return len(line) <= _MAX_RESULT_LENGTH and bool(_LOOKS_LIKE_RESULT.match(line))


def _to_number(text: str | None) -> float | None:
    return float(text) if text else None


def _to_date(text: str) -> date | None:
    written = re.sub(r"[/.\s]", "-", text)
    for date_format in _DATE_FORMATS:
        try:
            return datetime.strptime(written, date_format).date()
        except ValueError:
            continue
    return None
