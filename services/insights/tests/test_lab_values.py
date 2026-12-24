from datetime import date

import pytest

from app.parsing.lab_values import (
    find_collection_date,
    find_sex,
    parse_line,
    parse_report,
)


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


def test_reads_a_blood_count(read_report):
    report = parse_report(read_report("cbc_report.txt"))

    assert summary(report) == [
        ("718-7", 12.9, "g/dL", 11.5, 16.5),  # the range for women
        ("30341-2", 8, "mm/h", 0, 20),
        ("26464-8", 7400, "/uL", 4000, 11000),
        ("26453-1", 4.41, "10*6/uL", 3.8, 5.8),
        ("26515-7", 265000, "/uL", 150000, 400000),
        ("26449-9", 148, "/uL", 50, 400),
        ("26511-6", 58, "%", 40, 75),
        ("26478-8", 36, "%", 20, 50),
        ("26485-3", 4, "%", 2, 10),
        ("26450-7", 2, "%", 1, 6),
        ("30180-4", 0, "%", 0, 1),
        ("30428-7", 88.2, "fL", 76, 96),
        ("28539-5", 29.3, "pg", 27, 32),
        ("28540-3", 33.1, "g/dL", 29, 34),
        ("30385-9", 13.1, "%", 10, 16),
        ("28542-9", 9.8, "fL", 7, 11),
    ]
    assert report.unmatched == [
        "HCT/PCV 38.9 % Male: 40-54%, Female: 37-47%",
        "PCT 0.260 % 0.20%-0.60%",
        "PDW 15.2 % 10 - 18 %",
    ]
    # Only invoice and delivery dates.
    assert report.collected_on is None


def test_range_by_sex_needs_the_sex():
    line = "Hb 12.9 g/dL Male: 13-18, Female: 11.5-16.5"

    def limits(sex):
        value = parse_line(line, sex)
        return (value.value, value.low, value.high)

    assert limits("male") == (12.9, 13, 18)
    assert limits("female") == (12.9, 11.5, 16.5)
    # The result is still clear without it.
    assert limits(None) == (12.9, None, None)


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Sex : Male", "male"),
        ("Gender: F", "female"),
        ("Age/Sex: 45 Years / F", None),
        ("Sex: Male\nSex: Female", None),
        ("Male: 13-18, Female: 11.5-16.5", None),
    ],
)
def test_find_sex(text, expected):
    assert find_sex(text) == expected


@pytest.mark.parametrize(
    ("line", "value"),
    [
        ("WBC 8,300 /cumm", 8300),
        ("Platelet Count 1,50,000 /cumm", 150000),
        ("Platelet Count 150,000 /cumm", 150000),
    ],
)
def test_reads_commas_in_counts(line, value):
    assert parse_line(line).value == value


def test_shows_unknown_lines_with_other_units():
    lines = ["P-LCR 30.1 fL", "Unknown 27 pg", "Unknown 8 mm/1st hour"]
    assert parse_report("\n".join(lines)).unmatched == lines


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
        "WBC 8,30 /cumm",  # not a way to write thousands
        "WBC 8.3 10^3/uL",  # another unit: we don't convert
        "Neutrophils 4300 /cumm",  # the count, but we know the percentage
        "Procalcitonin (PCT) 0.2 ng/mL",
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
