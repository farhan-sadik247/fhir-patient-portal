"""Report text in, results out. Plain functions: no HTTP, no files, no FHIR."""

import re
from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Literal

from app.parsing.loinc_map import TEST_BY_ALIAS, LabTest, same_unit

Sex = Literal["male", "female"]

# The longest name first, so "Hb A1c" is not read as "Hb".
_NAMES = "|".join(
    re.escape(alias) for alias in sorted(TEST_BY_ALIAS, key=len, reverse=True)
)
# 201000, 12.4, 4,000 or 1,50,000 (one lakh fifty thousand).
_NUMBER = r"\d{1,7}(?:,\d{2,3})*(?:\.\d{1,3})?"
_UNIT = r"[a-z%/\u00b5\u03bc][^\s()\[\],;]*"
_FLAG = r"(?:high|low|h|l|\*)"

# A known name at the start of the line, and not only a part of a longer word.
_STARTS_WITH_NAME = re.compile(rf"(?:{_NAMES})(?![a-z0-9])", re.IGNORECASE)

# Name, number, unit, and maybe a range, which gets its own patterns.
#   FBS   108   mg/dL   70 - 100
#   Total Cholesterol: 210 H mg/dL (Ref: < 200)
_RESULT_LINE = re.compile(
    rf"""
    (?P<name>{_NAMES})
    (?:\s*[:=]\s*|\s+-\s+|\s+)
    (?P<value>{_NUMBER}) \s*
    (?:{_FLAG}\s+)?
    (?P<unit>{_UNIT})
    (?:\s+{_FLAG}(?!\S))?
    \s* (?P<range>.*)
    """,
    re.IGNORECASE | re.VERBOSE,
)

_LOW_TO_HIGH = r"(?P<{0}low>{1})\s*(?:-|\u2013|to)\s*(?P<{0}high>{1})"

# 70 - 100, (Ref: < 200), up to 150
_RANGE = re.compile(
    rf"""
    [(\[]? \s*
    (?:(?:ref|reference|normal)(?:\s+range)?\.?\s*:?\s*)?
    (?:
        {_LOW_TO_HIGH.format("", _NUMBER)}
      | (?:<|up\s+to) \s* (?P<only_high>{_NUMBER})
      | > \s* (?P<only_low>{_NUMBER})
    )
    (?:\s*(?P<unit>{_UNIT}))?
    \s* [)\]]?
    """,
    re.IGNORECASE | re.VERBOSE,
)

# Male: 40-54%, Female: 37-47%
_RANGE_BY_SEX = re.compile(
    rf"""
    male \s*:?\s* {_LOW_TO_HIGH.format("male_", _NUMBER)}
    (?:\s*(?P<male_unit>{_UNIT}))?
    \s* [,;]? \s*
    female \s*:?\s* {_LOW_TO_HIGH.format("female_", _NUMBER)}
    (?:\s*(?P<female_unit>{_UNIT}))?
    """,
    re.IGNORECASE | re.VERBOSE,
)

_SEX = re.compile(r"\b(?:sex|gender)\s*:?\s*(male|female|m|f)\b", re.IGNORECASE)

# 4,000 or 150,000 or 1,50,000. Not 4,00 or 12,5.
_GROUPED = re.compile(r"\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3}")

# The only unit we know with a space in it.
_MM_PER_HOUR = re.compile(r"mm\s*/\s*(?:1st\s+)?(?:hour|hr|h)\b", re.IGNORECASE)

# "WBC 7.2 10^3/uL": some text, a number and a unit. "Age 45 Years" is not.
_LOOKS_LIKE_RESULT = re.compile(
    r"[a-z].*\s\d[\d.,]*\s*"
    r"(?:%|(?:fl|pg)\b|[^\s/]*/(?:[dmu\u00b5\u03bc]?l|cumm|mm3|hpf|hr|h|g)\b)",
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
    sex = find_sex(text)
    for raw_line in text.splitlines():
        line = " ".join(raw_line.split())
        value = parse_line(line, sex)
        if value:
            report.values.append(value)
        elif _looks_like_result(line):
            report.unmatched.append(line)
    return report


def parse_line(line: str, sex: Sex | None = None) -> LabValue | None:
    """The result on this line, or None if any part of it is unclear."""
    # fullmatch: something we don't understand anywhere means "not sure".
    match = _RESULT_LINE.fullmatch(_tidy(line))
    if not match:
        return None

    test = TEST_BY_ALIAS[match["name"].lower()]
    value = _to_number(match["value"], test)
    if value is None or not same_unit(test, match["unit"]):
        return None

    limits = _parse_range(match["range"], test, sex) if match["range"] else (None, None)
    if limits is None:
        return None
    low, high = limits
    return LabValue(test=test, name=match["name"], value=value, low=low, high=high)


def _parse_range(
    text: str, test: LabTest, sex: Sex | None
) -> tuple[float | None, float | None] | None:
    """The low and high limit. None if the text is not a clear range."""
    if by_sex := _RANGE_BY_SEX.fullmatch(text):
        units = [by_sex["male_unit"], by_sex["female_unit"]]
        if sex is None:
            # The result is clear, only the range isn't: leave the range out.
            low_text = high_text = None
        else:
            low_text, high_text = by_sex[f"{sex}_low"], by_sex[f"{sex}_high"]
    elif match := _RANGE.fullmatch(text):
        units = [match["unit"]]
        low_text = match["low"] or match["only_low"]
        high_text = match["high"] or match["only_high"]
    else:
        return None

    if any(unit and not same_unit(test, unit) for unit in units):
        return None
    low = _to_number(low_text, test) if low_text else None
    high = _to_number(high_text, test) if high_text else None
    # A limit that is written but can't be read, or a range that is backwards.
    if (low_text and low is None) or (high_text and high is None):
        return None
    if low is not None and high is not None and high < low:
        return None
    return low, high


def find_sex(text: str) -> Sex | None:
    """The patient's sex on the report, or None if missing or not clear."""
    found = {word[0].lower() for word in _SEX.findall(text)}
    if len(found) != 1:
        return None
    return "male" if found == {"m"} else "female"


def find_collection_date(text: str) -> date | None:
    """The day the sample was taken, or None if missing or not clear."""
    dates = {_to_date(found) for found in _COLLECTED.findall(text)}
    # Two different days: we can't know which result belongs to which.
    return dates.pop() if len(dates) == 1 else None


def _looks_like_result(raw_line: str) -> bool:
    line = _tidy(raw_line)
    if _STARTS_WITH_NAME.match(line):
        return True
    return len(line) <= _MAX_RESULT_LENGTH and bool(_LOOKS_LIKE_RESULT.match(line))


def _tidy(line: str) -> str:
    """The same line, written the way our patterns expect it."""
    # "Haemoglobin(Hb)" and "Haemoglobin (Hb)" are the same name.
    return _MM_PER_HOUR.sub("mm/h", re.sub(r"\s*\(", " (", line))


def _to_number(text: str, test: LabTest) -> float | None:
    """The number, or None if a comma makes it unclear."""
    if "," not in text:
        return float(text)
    # 1,080 mg/dL could be a decimal comma. 4,000 cells can't.
    if test.is_count and _GROUPED.fullmatch(text):
        return float(text.replace(",", ""))
    return None


def _to_date(text: str) -> date | None:
    written = re.sub(r"[/.\s]", "-", text)
    for date_format in _DATE_FORMATS:
        try:
            return datetime.strptime(written, date_format).date()
        except ValueError:
            continue
    return None
