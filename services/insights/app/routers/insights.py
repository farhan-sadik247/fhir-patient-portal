from fastapi import APIRouter

from app.insights.trends import Reading, find_trend
from app.schemas import (
    Quantity,
    TrendObservation,
    TrendPoint,
    TrendRequest,
    TrendResult,
)

router = APIRouter(prefix="/insights", tags=["insights"])


@router.post("/trends")
def trends(request: TrendRequest) -> TrendResult:
    """Describe how the results of one test change over time."""
    trend = find_trend([to_reading(o) for o in request.observations])
    return TrendResult(
        code=request.code,
        unit=trend.unit,
        points=[TrendPoint(date=r.time, value=r.value) for r in trend.readings],
        direction=trend.direction,
        outOfRangeCount=trend.out_of_range,
        skippedCount=trend.skipped,
        summary=trend.summary,
    )


def to_reading(observation: TrendObservation) -> Reading:
    quantity = observation.valueQuantity
    first_range = (observation.referenceRange or [None])[0]

    def limit(side: Quantity | None) -> float | None:
        # A limit in another unit can't be compared with this value.
        return side.value if side and side.unit == quantity.unit else None

    return Reading(
        time=observation.effectiveDateTime,
        value=quantity.value,
        unit=quantity.unit,
        low=limit(first_range.low) if first_range else None,
        high=limit(first_range.high) if first_range else None,
    )
