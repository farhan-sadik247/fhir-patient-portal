"""The JSON we send back. Field names are FHIR's, so camelCase."""

from typing import Literal

from pydantic import BaseModel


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
