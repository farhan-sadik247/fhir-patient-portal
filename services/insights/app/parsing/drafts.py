from datetime import date
from uuid import UUID

from app.parsing.lab_values import LabValue
from app.parsing.loinc_map import LOINC
from app.schemas import (
    CodeableConcept,
    Coding,
    ObservationDraft,
    Quantity,
    Reference,
    ReferenceRange,
)

CATEGORY_SYSTEM = "http://terminology.hl7.org/CodeSystem/observation-category"


def to_draft(
    lab_value: LabValue, patient_id: UUID, collected_on: date | None
) -> ObservationDraft:
    """One result as a FHIR Observation, like the mappers in the API."""
    test = lab_value.test

    def quantity(value: float | None) -> Quantity | None:
        return None if value is None else Quantity(value=value, unit=test.unit)

    has_range = lab_value.low is not None or lab_value.high is not None
    return ObservationDraft(
        category=[
            CodeableConcept(coding=[Coding(system=CATEGORY_SYSTEM, code="laboratory")])
        ],
        code=CodeableConcept(
            coding=[Coding(system=LOINC, code=test.code, display=test.display)],
            text=lab_value.name,
        ),
        subject=Reference(reference=f"Patient/{patient_id}"),
        effectiveDateTime=collected_on.isoformat() if collected_on else None,
        valueQuantity=Quantity(value=lab_value.value, unit=test.unit),
        referenceRange=(
            [
                ReferenceRange(
                    low=quantity(lab_value.low), high=quantity(lab_value.high)
                )
            ]
            if has_range
            else None
        ),
    )
