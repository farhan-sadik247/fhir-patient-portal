from datetime import date

import pytest

from app.parsing.lab_values import find_collection_date, parse_line, parse_report


def summary(report):
    return [(v.test.code, v.value, v.test.unit, v.low, v.high) for v in report.values]


def test_reads_a_table(read_report):
    report = parse_report(read_report("simple_report.txt"))

    assert summary(report) == [
        ("1558-6", 108, "mg/dL", 70, 100),
        ("718-7", 12.4, "g/dL", 12, 15.5),
        ("4548-4", 5.9, "%", 4, 5.6),
    ]
    assert report.unmatched == []
    # Not the date of birth, and not the report date.
    assert report.collected_on == date(2026, 12, 18)


def test_reads_flags_and_one_sided_ranges(read_report):
    report = parse_report(read_report("lipid_report.txt"))

    assert summary(report) == [
        ("2093-3", 210, "mg/dL", None, 200),
        ("2085-9", 45, "mg/dL", 40, None),
        ("2571-8", 160, "mg/dL", None, 150),
    ]
    # LDL is a real result, but not one we know. The ratio has no unit.
    assert report.unmatched == ["LDL Cholesterol: 133 mg/dL (Ref: < 130)"]
    assert report.collected_on == date(2026, 11, 5)


def test_does_not_guess(read_report):
    report = parse_report(read_report("unclear_report.txt"))

    assert summary(report) == [("2160-0", 0.9, "mg/dL", 0.6, 1.2)]
    assert report.unmatched == [
        "FBS 6.0 mmol/L 3.9 - 5.6",
        "Hb 13.5",
        "TSH <0.01 mIU/L",
        "WBC 7.2 10^3/uL 4.0 - 11.0",
    ]
    # Only "Date:", which may be the day of printing.
    assert report.collected_on is None


@pytest.mark.parametrize(
    ("line", "code"),
    [
        ("Hb 13.5 g/dL", "718-7"),
        ("Hb A1c 5.9 %", "4548-4"),
        ("HBA1C: 5.9%", "4548-4"),
        ("Haemoglobin 13.5 gm/dl", "718-7"),
        ("TSH 2.1 \u00b5IU/mL", "3016-3"),
        ("TSH 2.1 \u03bcIU/mL 0.4 - 4.0 mIU/L", "3016-3"),
    ],
)
def test_knows_other_spellings(line, code):
    value = parse_line(line)

    assert value is not None
    assert value.test.code == code


@pytest.mark.parametrize(
    "line",
    [
        "Blood Sugar 108 mg/dL",  # fasting or random?
        "Creatinine 90 mg/dL",  # blood or urine?
        "FBS 1,080 mg/dL",  # a thousand, or a decimal comma?
        "Hb -13.5 g/dL",
        "Hb 13.5 g/dL 17.0 - 13.0",  # the range is backwards
        "Hb 13.5 g/dL 130 - 170 g/L",  # the range has another unit
        "FBS 108 mg/dL 96 mg/dL",  # which one is the result?
        "HbF 0.5 g/dL",  # another test that starts with Hb
    ],
)
def test_rejects_unclear_lines(line):
    assert parse_line(line) is None


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Collected: 2026-12-18", date(2026, 12, 18)),
        ("Date of collection 03/04/2026", date(2026, 4, 3)),  # day first
        ("Collected on 18 Dec 2026", date(2026, 12, 18)),
        ("Collected: 31/02/2026", None),
        ("Collected by Rahim DOB 01/01/1981", None),
        ("Sample collection at home\nDOB: 01/01/1981", None),
        ("Collected: 18/12/2026\nCollected: 19/12/2026", None),
    ],
)
def test_collection_date(text, expected):
    assert find_collection_date(text) == expected
