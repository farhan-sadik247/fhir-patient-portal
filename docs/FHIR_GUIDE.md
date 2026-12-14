# FHIR Guide (project scope)

Reference spec: https://hl7.org/fhir/R4/

FHIR splits health data into **resources**: JSON objects with a fixed shape, each with a `resourceType` and an `id`, served over REST. Resources point to each other with **references** like `{ "reference": "Patient/123" }`.

This project supports **six resources** and a **small set of search parameters**. Anything not listed here is out of scope.

## General rules

| Rule | Detail |
|---|---|
| Base URL | `/fhir` |
| Content type | `application/fhir+json` |
| IDs | Server-assigned UUID. Ignore any `id` sent on create. |
| Meta | Every resource returns `meta.versionId` (integer as string, starts at `"1"`) and `meta.lastUpdated` (ISO 8601). Increment version on each update. |
| Read | `GET /fhir/{Type}/{id}` → resource or 404 |
| Search | `GET /fhir/{Type}?param=value` → `Bundle` (type `searchset`) |
| Create | `POST /fhir/{Type}` → 201 + resource + `Location` header |
| Update | `PUT /fhir/{Type}/{id}` → 200 + resource |
| Delete | Not supported. Use status changes instead (for example, Appointment `cancelled`). |
| Errors | `OperationOutcome` with matching HTTP status |
| Paging | `_count` (default 20, max 100) and `_offset`; Bundle includes `link` with `self` and `next` |

### Bundle (search result)

```json
{
  "resourceType": "Bundle",
  "type": "searchset",
  "total": 1,
  "link": [{ "relation": "self", "url": "/fhir/Patient?name=rahim" }],
  "entry": [
    { "fullUrl": "/fhir/Patient/7b1c...", "resource": { "resourceType": "Patient", "id": "7b1c..." } }
  ]
}
```

### OperationOutcome (error)

```json
{
  "resourceType": "OperationOutcome",
  "issue": [
    { "severity": "error", "code": "not-found", "diagnostics": "Patient/abc not found" }
  ]
}
```

Map HTTP status to `issue.code`: 400 → `invalid`, 401 → `login`, 403 → `forbidden`, 404 → `not-found`, 409 → `conflict`, 500 → `exception`.

## Supported resources

### 1. Patient

```json
{
  "resourceType": "Patient",
  "id": "uuid",
  "meta": { "versionId": "1", "lastUpdated": "2026-12-14T10:00:00Z" },
  "active": true,
  "name": [{ "use": "official", "family": "Hossain", "given": ["Rahim"] }],
  "telecom": [
    { "system": "phone", "value": "+8801700000000", "use": "mobile" },
    { "system": "email", "value": "rahim@example.com" }
  ],
  "gender": "male",
  "birthDate": "1990-05-20",
  "address": [{ "city": "Dhaka", "country": "BD" }]
}
```
Required on create: `name` (at least one with `family` or `given`), `gender`, `birthDate`.
`gender` values: `male | female | other | unknown`.

**Search params:** `_id`, `name` (matches family or given, partial, case-insensitive), `family`, `given`, `birthdate`, `gender`, `telecom`.

### 2. Practitioner

```json
{
  "resourceType": "Practitioner",
  "id": "uuid",
  "active": true,
  "name": [{ "family": "Karim", "given": ["Nusrat"], "prefix": ["Dr."] }],
  "telecom": [{ "system": "email", "value": "dr.nusrat@example.com" }],
  "qualification": [{ "code": { "text": "MBBS, FCPS (Medicine)" } }]
}
```
**Search params:** `_id`, `name`, `active`.

### 3. Appointment

```json
{
  "resourceType": "Appointment",
  "id": "uuid",
  "status": "booked",
  "description": "Follow-up for blood pressure",
  "start": "2026-12-20T04:00:00Z",
  "end": "2026-12-20T04:20:00Z",
  "participant": [
    { "actor": { "reference": "Patient/uuid" }, "status": "accepted" },
    { "actor": { "reference": "Practitioner/uuid" }, "status": "accepted" }
  ]
}
```
`status` values used: `proposed | booked | fulfilled | cancelled | noshow`.
Rules: `end` > `start`; no overlapping `booked` appointment for the same practitioner; only `booked` → `cancelled` allowed for patients.

**Search params:** `_id`, `patient`, `practitioner`, `date` (supports `ge`, `le` prefixes, e.g. `date=ge2026-12-01`), `status`.

### 4. Encounter

```json
{
  "resourceType": "Encounter",
  "id": "uuid",
  "status": "finished",
  "class": { "system": "http://terminology.hl7.org/CodeSystem/v3-ActCode", "code": "AMB", "display": "ambulatory" },
  "subject": { "reference": "Patient/uuid" },
  "participant": [{ "individual": { "reference": "Practitioner/uuid" } }],
  "appointment": [{ "reference": "Appointment/uuid" }],
  "period": { "start": "2026-12-20T04:00:00Z", "end": "2026-12-20T04:18:00Z" },
  "reasonCode": [{ "text": "High blood pressure follow-up" }]
}
```
`status` values used: `planned | in-progress | finished | cancelled`.
When an Encounter linked to an Appointment is `finished`, set the Appointment to `fulfilled`.

**Search params:** `_id`, `patient`, `practitioner`, `date`, `status`.

### 5. MedicationRequest (prescription)

```json
{
  "resourceType": "MedicationRequest",
  "id": "uuid",
  "status": "active",
  "intent": "order",
  "medicationCodeableConcept": { "text": "Amlodipine 5 mg tablet" },
  "subject": { "reference": "Patient/uuid" },
  "encounter": { "reference": "Encounter/uuid" },
  "requester": { "reference": "Practitioner/uuid" },
  "authoredOn": "2026-12-20T04:15:00Z",
  "dosageInstruction": [
    {
      "text": "1 tablet once daily after breakfast",
      "timing": {
        "repeat": { "frequency": 1, "period": 1, "periodUnit": "d", "timeOfDay": ["08:30:00"],
                    "boundsPeriod": { "start": "2026-12-20", "end": "2027-01-19" } }
      },
      "doseAndRate": [{ "doseQuantity": { "value": 1, "unit": "tablet" } }]
    }
  ]
}
```
`status` values used: `active | completed | stopped | cancelled`.
Reminders use `timing.repeat.timeOfDay` and `boundsPeriod`. Medicine is free text (`medicationCodeableConcept.text`) for now. No drug database.

**Search params:** `_id`, `patient`, `status`, `requester`.

### 6. Observation (lab result / vital sign)

```json
{
  "resourceType": "Observation",
  "id": "uuid",
  "status": "final",
  "category": [{ "coding": [{ "system": "http://terminology.hl7.org/CodeSystem/observation-category", "code": "laboratory" }] }],
  "code": { "coding": [{ "system": "http://loinc.org", "code": "1558-6", "display": "Fasting glucose [Mass/volume] in Serum or Plasma" }], "text": "Fasting blood sugar" },
  "subject": { "reference": "Patient/uuid" },
  "encounter": { "reference": "Encounter/uuid" },
  "effectiveDateTime": "2026-12-20T03:00:00Z",
  "valueQuantity": { "value": 108, "unit": "mg/dL", "system": "http://unitsofmeasure.org", "code": "mg/dL" },
  "referenceRange": [{ "low": { "value": 70, "unit": "mg/dL" }, "high": { "value": 100, "unit": "mg/dL" } }]
}
```
`status` values used: `preliminary` (from lab-report parsing, needs review) | `final` | `cancelled`.
`category` codes used: `laboratory`, `vital-signs`.

Blood pressure uses `component` instead of `valueQuantity`:
```json
{
  "code": { "coding": [{ "system": "http://loinc.org", "code": "85354-9", "display": "Blood pressure panel" }] },
  "component": [
    { "code": { "coding": [{ "system": "http://loinc.org", "code": "8480-6", "display": "Systolic blood pressure" }] },
      "valueQuantity": { "value": 132, "unit": "mmHg" } },
    { "code": { "coding": [{ "system": "http://loinc.org", "code": "8462-4", "display": "Diastolic blood pressure" }] },
      "valueQuantity": { "value": 86, "unit": "mmHg" } }
  ]
}
```

**Search params:** `_id`, `patient`, `category`, `code` (LOINC code), `date`, `status`.

## LOINC codes used in seed data

| Test | LOINC | Unit |
|---|---|---|
| Fasting glucose | 1558-6 | mg/dL |
| Hemoglobin | 718-7 | g/dL |
| Blood pressure panel | 85354-9 | (components) |
| Systolic BP | 8480-6 | mmHg |
| Diastolic BP | 8462-4 | mmHg |

Add more only after checking the code on https://loinc.org.

## Implementation tips

- Use types from `@medplum/fhirtypes` (`import { Patient } from '@medplum/fhirtypes'`) for all FHIR JSON in TypeScript.
- Keep FHIR JSON building in **mappers**, not in controllers or services.
- Validate incoming resources with a DTO for the fields we require and a check that `resourceType` matches the route.
- For reference reading, write one helper: `parseReference("Patient/abc") → { type: "Patient", id: "abc" }`.
- To compare shapes, look at Medplum's docs and its Foo Medical sample app (Apache 2.0).
