import pytest

from app.routers.parse import MAX_FILE_BYTES

PATIENT_ID = "3f2b8c1e-5d4a-4c7b-9e21-7a6f0d1c2b3a"


@pytest.fixture
def upload(client, auth):
    """Sends a file to the endpoint, with the right key."""

    def send(content: bytes, patient_id: str = PATIENT_ID):
        return client.post(
            "/parse/lab-report",
            headers=auth,
            files={"file": ("report.pdf", content, "application/pdf")},
            data={"patientId": patient_id},
        )

    return send


def test_pdf_in_drafts_out(upload, make_pdf, read_report):
    response = upload(make_pdf(read_report("simple_report.txt")))

    assert response.status_code == 200
    body = response.json()
    assert body["unmatched"] == []
    assert body["confidence"] == 1
    assert len(body["observations"]) == 3
    assert body["observations"][0] == {
        "resourceType": "Observation",
        "status": "preliminary",
        "category": [
            {
                "coding": [
                    {
                        "system": "http://terminology.hl7.org/CodeSystem/observation-category",
                        "code": "laboratory",
                    }
                ]
            }
        ],
        "code": {
            "coding": [
                {
                    "system": "http://loinc.org",
                    "code": "1558-6",
                    "display": "Fasting glucose [Mass/volume] in Serum or Plasma",
                }
            ],
            "text": "Fasting Blood Sugar",
        },
        "subject": {"reference": f"Patient/{PATIENT_ID}"},
        "effectiveDateTime": "2026-12-18",
        "valueQuantity": {"value": 108, "unit": "mg/dL"},
        "referenceRange": [
            {
                "low": {"value": 70, "unit": "mg/dL"},
                "high": {"value": 100, "unit": "mg/dL"},
            }
        ],
    }


def test_unknown_date_is_left_out(upload, make_pdf, read_report):
    body = upload(make_pdf(read_report("unclear_report.txt"))).json()

    assert body["confidence"] == 0.2  # 1 of 5 result lines
    # Left out, not null: the API's Zod schema refuses null.
    assert "effectiveDateTime" not in body["observations"][0]


def test_report_without_results(upload, make_pdf):
    response = upload(make_pdf("Nothing to see here"))

    assert response.status_code == 200
    assert response.json() == {"observations": [], "unmatched": [], "confidence": 0}


def test_not_a_pdf_is_415(upload):
    assert upload(b"hello").status_code == 415


def test_too_large_is_413(upload):
    assert upload(b"%PDF-" + b"0" * MAX_FILE_BYTES).status_code == 413


def test_damaged_pdf_is_422(upload):
    response = upload(b"%PDF-1.7 this is not really a PDF")

    assert response.status_code == 422
    # A text from us, not FastAPI's list of wrong fields.
    assert isinstance(response.json()["detail"], str)


def test_pdf_without_text_is_422(upload, make_pdf):
    response = upload(make_pdf(""))

    assert response.status_code == 422
    assert "no text" in response.json()["detail"]


def test_patient_id_must_be_a_uuid(upload, make_pdf):
    assert upload(make_pdf("Hb 13.5 g/dL"), patient_id="1").status_code == 422
