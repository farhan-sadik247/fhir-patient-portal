"""The JSON we receive and send. Field names are FHIR's, so camelCase."""

from typing import Literal

from pydantic import AwareDatetime, BaseModel, Field


class Coding(BaseModel):
    system: str
    code: str
    display: str | None = None


class CodeableConcept(BaseModel):
    coding: list[Coding]
    text: str | None = None


class Reference(BaseModel):
    reference: str


class Quantity(BaseModel):
    value: float
    unit: str


class ReferenceRange(BaseModel):
    """The normal range. One side may be open ("under 200")."""

    low: Quantity | None = None
    high: Quantity | None = None


class ObservationDraft(BaseModel):
    """One result, not checked by a person yet.

    https://hl7.org/fhir/R4/observation.html
    """

    resourceType: Literal["Observation"] = "Observation"
    status: Literal["preliminary"] = "preliminary"
    category: list[CodeableConcept]
    code: CodeableConcept
    subject: Reference
    # The day the sample was taken, if the report says it. Never a guess.
    effectiveDateTime: str | None = None
    valueQuantity: Quantity
    referenceRange: list[ReferenceRange] | None = None


class LabReportResult(BaseModel):
    observations: list[ObservationDraft]
    # Lines that look like a result, but that we could not read safely.
    unmatched: list[str]
    # The share of result lines we could read, from 0 to 1.
    confidence: float


class TrendObservation(BaseModel):
    """The parts of an Observation that a trend needs. Others are ignored."""

    # Aware = with a time zone. Without one, two moments can't be compared.
    effectiveDateTime: AwareDatetime
    valueQuantity: Quantity
    referenceRange: list[ReferenceRange] | None = None


class TrendRequest(BaseModel):
    code: str
    observations: list[TrendObservation] = Field(max_length=1000)


class TrendPoint(BaseModel):
    date: AwareDatetime
    value: float


class TrendResult(BaseModel):
    code: str
    # Of all points. None if there are no points.
    unit: str | None
    points: list[TrendPoint]
    direction: Literal["rising", "falling", "stable", "unknown"]
    outOfRangeCount: int
    # Readings left out, because they have another unit than the newest one.
    skippedCount: int
    summary: str
