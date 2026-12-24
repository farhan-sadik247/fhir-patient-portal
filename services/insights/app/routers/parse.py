from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.parsing.drafts import to_draft
from app.parsing.extract_text import UnreadableReport, extract_text
from app.parsing.lab_values import parse_report
from app.schemas import LabReportResult

MAX_FILE_BYTES = 5 * 1024 * 1024

router = APIRouter(prefix="/parse", tags=["parse"])


# `def`, not `async def`: reading a PDF keeps the CPU busy. FastAPI runs a
# plain `def` in a separate thread, so other requests don't have to wait.
@router.post("/lab-report", response_model_exclude_none=True)
def parse_lab_report(
    file: Annotated[UploadFile, File()],
    patient_id: Annotated[UUID, Form(alias="patientId")],
) -> LabReportResult:
    """Read a lab report (a PDF with text) and return Observation drafts."""
    # One byte more than allowed is enough to know that it is too big.
    content = file.file.read(MAX_FILE_BYTES + 1)
    if len(content) > MAX_FILE_BYTES:
        raise HTTPException(status_code=413, detail="The file is larger than 5 MB")
    # Look at the content: the file name and content type can say anything.
    if not content.startswith(b"%PDF-"):
        raise HTTPException(status_code=415, detail="Only PDF files are supported")

    try:
        text = extract_text(content)
    except UnreadableReport as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

    report = parse_report(text)
    read = len(report.values)
    total = read + len(report.unmatched)
    return LabReportResult(
        observations=[
            to_draft(value, patient_id, report.collected_on) for value in report.values
        ],
        unmatched=report.unmatched,
        confidence=round(read / total, 2) if total else 0,
    )
