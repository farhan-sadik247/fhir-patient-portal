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
│   ├── security.py          # X-API-Key check
│   ├── routers/
│   │   ├── parse.py
│   │   └── insights.py
│   ├── parsing/
│   │   ├── extract_text.py  # pdf → text (pdfplumber); image → text (OCR) later
│   │   ├── lab_values.py    # find test names, values, units, ranges
│   │   ├── loinc_map.py     # test name aliases → LOINC code and unit
│   │   └── drafts.py        # values → FHIR Observation drafts
│   ├── insights/
│   │   └── trends.py
│   └── schemas.py           # pydantic models (Observation draft, etc.)
├── tests/
├── requirements.txt         # to run
├── requirements-dev.txt     # to run and test
└── Dockerfile               # later
```

## Endpoints

All except `/health` require header `X-API-Key: <INSIGHTS_API_KEY>` (**401** otherwise).

### `POST /parse/lab-report`
Request: `multipart/form-data` with `file` (a PDF with text, max 5 MB and 20 pages) and `patientId` (UUID).

Response:
```json
{
  "observations": [
    {
      "resourceType": "Observation",
      "status": "preliminary",
      "category": [{ "coding": [{ "system": "http://terminology.hl7.org/CodeSystem/observation-category", "code": "laboratory" }] }],
      "code": { "coding": [{ "system": "http://loinc.org", "code": "1558-6", "display": "Fasting glucose [Mass/volume] in Serum or Plasma" }], "text": "Fasting Blood Sugar" },
      "subject": { "reference": "Patient/<patientId>" },
      "effectiveDateTime": "2026-12-18",
      "valueQuantity": { "value": 108, "unit": "mg/dL" },
      "referenceRange": [{ "low": { "value": 70, "unit": "mg/dL" }, "high": { "value": 100, "unit": "mg/dL" } }]
    }
  ],
  "unmatched": ["Some line we could not map"],
  "confidence": 0.5
}
```

- `effectiveDateTime` is only the **day** of collection, and is left out if the report doesn't clearly say it. `POST /fhir/Observation` wants a time and a zone, so NestJS must complete it before saving.
- `unmatched`: lines that look like a result but could not be read safely.
- `confidence`: the share of result lines that could be read (0 to 1), not the chance that the values are right.
- Errors: **413** too large, **415** not a PDF, **422** damaged, locked, too many pages or no text (a scan). Trying again doesn't help.

### `POST /insights/trends`
Request: `{ "code": "1558-6", "observations": [ ... ] }`. Of each Observation only `effectiveDateTime` (with a time zone), `valueQuantity` and `referenceRange` are used, and NestJS sends nothing else.

Response:
```json
{
  "code": "1558-6",
  "unit": "mg/dL",
  "points": [{ "date": "2026-10-01T03:00:00Z", "value": 96 }, { "date": "2026-12-17T18:00:00Z", "value": 108 }],
  "direction": "rising",
  "outOfRangeCount": 1,
  "skippedCount": 0,
  "summary": "Over the last 2 readings the value went up: from 96 to 108 mg/dL. The latest reading is above its reference range."
}
```

- `direction`: `rising`, `falling`, `stable` (5 % or less) or `unknown` (fewer than 2 readings), from the last 3 readings.
- `skippedCount`: readings in another unit than the newest one.
- The summary describes the numbers. It never gives medical advice.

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

# tests only (requirements-dev.txt)
pytest
httpx2
fpdf2

# later, for OCR
pytesseract
pillow
```

## Testing

- Put 3–5 **fake** sample lab reports (made by you, no real data) in `tests/fixtures/`.
- Test that each expected value is extracted with the right LOINC code and unit.
