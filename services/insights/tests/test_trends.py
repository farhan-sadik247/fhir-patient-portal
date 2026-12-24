from datetime import UTC, datetime

import pytest

from app.insights.trends import Reading, find_direction, find_trend


def reading(day, value, unit="mg/dL", low=70, high=100):
    return Reading(datetime(2026, 12, day, tzinfo=UTC), value, unit, low, high)


@pytest.mark.parametrize(
    ("values", "expected"),
    [
        ([], "unknown"),
        ([96], "unknown"),
        ([96, 108], "rising"),
        ([108, 96], "falling"),
        ([100, 105], "stable"),  # exactly 5 %
        ([100, 106], "rising"),
        ([200, 100, 101, 102], "stable"),  # the old 200 is not recent
        ([0, 0], "stable"),
        ([0, 1], "rising"),
    ],
)
def test_direction(values, expected):
    assert find_direction(values) == expected


def test_sorts_and_describes():
    trend = find_trend([reading(18, 108), reading(1, 96)])

    assert [r.value for r in trend.readings] == [96, 108]
    assert trend.out_of_range == 1
    assert trend.summary == (
        "Over the last 2 readings the value went up: from 96 to 108 mg/dL. "
        "The latest reading is above its reference range."
    )


def test_leaves_out_other_units():
    trend = find_trend([reading(1, 6, "mmol/L"), reading(2, 96)])

    assert (trend.unit, len(trend.readings), trend.skipped) == ("mg/dL", 1, 1)
    assert trend.summary == "There is one reading: 96 mg/dL."


def test_no_range_is_not_out_of_range():
    assert find_trend([reading(1, 500, low=None, high=None)]).out_of_range == 0


def test_below_an_open_range():
    trend = find_trend([reading(1, 30, low=40, high=None)])
    assert trend.summary.endswith("is below its reference range.")


def observation(moment, value, **more):
    return {
        "effectiveDateTime": moment,
        "valueQuantity": {"value": value, "unit": "mg/dL"},
        **more,
    }


def test_endpoint(client, auth):
    limits = [{"high": {"value": 100, "unit": "mg/dL"}}]
    response = client.post(
        "/insights/trends",
        headers=auth,
        json={
            "code": "1558-6",
            "observations": [
                observation("2026-12-17T18:00:00Z", 108, referenceRange=limits),
                observation("2026-10-01T03:00:00Z", 96),
            ],
        },
    )

    assert response.status_code == 200
    assert response.json() == {
        "code": "1558-6",
        "unit": "mg/dL",
        "points": [
            {"date": "2026-10-01T03:00:00Z", "value": 96},
            {"date": "2026-12-17T18:00:00Z", "value": 108},
        ],
        "direction": "rising",
        "outOfRangeCount": 1,
        "skippedCount": 0,
        "summary": (
            "Over the last 2 readings the value went up: from 96 to 108 mg/dL. "
            "The latest reading is above its reference range."
        ),
    }


def test_endpoint_without_readings(client, auth):
    body = {"code": "1558-6", "observations": []}
    response = client.post("/insights/trends", headers=auth, json=body)

    assert response.json()["direction"] == "unknown"
    assert response.json()["unit"] is None


def test_endpoint_needs_the_key_and_a_time_zone(client, auth):
    body = {"code": "1558-6", "observations": [observation("2026-12-17T18:00:00", 1)]}

    assert client.post("/insights/trends", json=body).status_code == 401
    assert client.post("/insights/trends", headers=auth, json=body).status_code == 422
