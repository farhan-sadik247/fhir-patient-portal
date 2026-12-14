# FastAPI Insights Service

Location: `services/insights/`
Starts in **Phase 5**. Do not build before the Observation module exists in NestJS.

## Role

A **stateless** Python service that does work Python is better at. It never touches the database and is never called by the frontend. Only the NestJS API calls it, using an internal API key.

Jobs:
1. **Lab report parsing**: file in → FHIR `Observation` drafts out.
2. **Trend insights**: a list of Observations in → simple summary out.
3. **Duplicate medicine check** (stretch): list of MedicationRequests in → warnings out.

## Structure

```
services/insights/
├── app/
│   ├── main.py              # FastAPI app, routers, API-key dependency
│   ├── config.py            # pydantic-settings
│   ├── routers/
│   │   ├── parse.py
│   │   └── insights.py
│   ├── parsing/
│   │   ├── extract_text.py  # pdf → text (pdfplumber), image → text (OCR)
│   │   ├── lab_values.py    # find test names, values, units, ranges
│   │   └── loinc_map.py     # test name aliases → LOINC code
│   ├── insights/
│   │   └── trends.py
│   └── schemas.py           # pydantic models (Observation draft, etc.)
├── tests/
├── requirements.txt
└── Dockerfile
```

## Endpoints

All require header `X-API-Key: <INSIGHTS_API_KEY>`.

### `POST /parse/lab-report`
Request: `multipart/form-data` with `file` and `patientId`.

Response:
```json
{
  "observations": [
    {
      "resourceType": "Observation",
      "status": "preliminary",
      "category": [{ "coding": [{ "system": "http://terminology.hl7.org/CodeSystem/observation-category", "code": "laboratory" }] }],
      "code": { "coding": [{ "system": "http://loinc.org", "code": "1558-6" }], "text": "Fasting Blood Sugar" },
      "subject": { "reference": "Patient/<patientId>" },
      "effectiveDateTime": "2026-12-18",
      "valueQuantity": { "value": 108, "unit": "mg/dL" },
      "referenceRange": [{ "low": { "value": 70 }, "high": { "value": 100 } }]
    }
  ],
  "unmatched": ["Some line we could not map"],
  "confidence": 0.82
}
```

### `POST /insights/trends`
Request: `{ "code": "1558-6", "observations": [ ...FHIR Observations... ] }`
Response:
```json
{
  "code": "1558-6",
  "points": [{ "date": "2026-10-01", "value": 96 }, { "date": "2026-12-18", "value": 108 }],
  "direction": "rising",
  "outOfRangeCount": 1,
  "summary": "Fasting glucose has risen over the last 2 readings and the latest is above the reference range."
}
```

### `GET /health`
`{ "status": "ok" }`. No API key needed.

## Parsing approach (start simple, improve later)

1. **v1, rules:** extract text with `pdfplumber`; match known test names from `loinc_map.py` (include common local lab report spellings, e.g. "FBS", "Fasting Blood Sugar", "Hb", "Haemoglobin"); read the number and unit on the same line.
2. **v2, OCR for images:** `pytesseract` (needs Tesseract installed in the Docker image).
3. **v3, LLM (optional):** send the extracted text to an LLM with a strict JSON schema, then validate with pydantic. Always keep results `preliminary` so the patient confirms them.

Always prefer returning **fewer, correct** values over many guesses. Anything uncertain goes into `unmatched`.

## Communication with NestJS

- NestJS `lab-report` queue processor calls `POST /parse/lab-report` over HTTP (timeout 30s, 2 retries).
- NestJS saves the returned drafts as `Observation` rows linked to the `UploadJob`.
- Shared secret in both `.env` files: `INSIGHTS_API_KEY`.

## Requirements (initial)

```
fastapi
uvicorn[standard]
pydantic
pydantic-settings
python-multipart
pdfplumber
pytesseract
pillow
pytest
httpx
```

## Testing

- Put 3–5 **fake** sample lab reports (made by you, no real data) in `tests/fixtures/`.
- Test that each expected value is extracted with the right LOINC code and unit.
