# API Spec

Base URL (local): `http://localhost:3001`
Swagger UI: `http://localhost:3001/docs`
Auth: `Authorization: Bearer <jwt>` on all routes except `/`, register, login, health and `/docs`. No valid token: **401**. Wrong role: **403**. (On `/fhir`, both are an `OperationOutcome`.)

Roles: **P** = patient, **D** = practitioner (doctor), **A** = admin. "Own" means the resource belongs to the logged-in patient.

## Auth and account (`/api`)

| Method | Path | Who | Description |
|---|---|---|---|
| POST | `/api/auth/register` | public | Register a patient. Body: email, password (12–128 chars), given, family, gender, birthDate (`YYYY-MM-DD`). Creates Patient + User in one transaction. **201** with the same body as login; **409** if the email is taken; **400** lists every invalid field. |
| POST | `/api/auth/login` | public | Body: email, password. **200** `{ accessToken, user: { id, role, patientId, practitionerId } }` (each id is `null` when the account has no such link). **401** `Invalid email or password` for both unknown email and wrong password. |
| GET | `/api/auth/me` | P D A | **200** `{ id, email, role, patientId, practitionerId }`, read from the database; **401** if the account no longer exists |
| POST | `/api/admin/practitioners` | A | Create a practitioner account (Practitioner + User in one transaction). Body: email, password (12–128 chars, chosen by the admin), given, family, optional prefix and qualification (text). **201** `{ id, email, role, practitionerId }`, no token; **409** if the email is taken; **400** lists every invalid field. |
| GET | `/api/health` | public | `{ status: "ok", database: "up" }`; **503** with `{ status: "error", database: "down" }` if Postgres is unreachable |

## FHIR (`/fhir`)

### Patient
| Method | Path | Who |
|---|---|---|
| POST | `/fhir/Patient` | A (patients are created by `/api/auth/register`) |
| GET | `/fhir/Patient/:id` | P (own), D (own patients), A |
| GET | `/fhir/Patient?name=&birthdate=&gender=` | D (limited to own patients), A |
| PUT | `/fhir/Patient/:id` | P (own), A |

> A patient asking for another patient gets **403**, also for ids that don't exist. A practitioner's own patients: a non-cancelled appointment, or any recorded visit. Anyone else's patient gives a practitioner **404**, the same as an unknown id, and is left out of search results and `total`.

### Practitioner
| Method | Path | Who |
|---|---|---|
| GET | `/fhir/Practitioner/:id` | P D A |
| GET | `/fhir/Practitioner?name=&active=` | P D A |
| PUT | `/fhir/Practitioner/:id` | D (own), A |

No `POST`: practitioners are created with their account by `POST /api/admin/practitioners`.

### Appointment
| Method | Path | Who |
|---|---|---|
| POST | `/fhir/Appointment` | P (for self), A |
| GET | `/fhir/Appointment/:id` | participants, A |
| GET | `/fhir/Appointment?patient=&practitioner=&date=&status=` | P (own only), D (own only), A |
| PUT | `/fhir/Appointment/:id` | P (cancel own), D (status changes on own), A |

> `POST`: patients may only book an exact slot from the slots endpoint (**400** otherwise); admins any future time.
>
> `PUT`: patients may only change their own `booked` appointment to `cancelled`, before it starts; practitioners only the status. Forbidden change **403**, already cancelled or started **400**, changed by someone else in the meantime **409**. Someone else's appointment gives **404**, the same as an unknown id. Searching for other people's appointments gives an empty Bundle.

Extra (non-FHIR helper):

| Method | Path | Who | Description |
|---|---|---|---|
| GET | `/api/practitioners/:id/slots?date=2026-12-20` | P D A | Free 20-minute slots for a day (09:00–17:00 Asia/Dhaka), without booked and past ones. **200** `{ date, timeZone, slots: [{ start, end }] }`, times in UTC; **400** bad date; **404** unknown practitioner |

### Encounter
| Method | Path | Who |
|---|---|---|
| POST | `/fhir/Encounter` | D, A |
| GET | `/fhir/Encounter/:id` | P (own), D (own), A |
| GET | `/fhir/Encounter?patient=&practitioner=&date=&status=` | P (own only), D (own only), A |
| PUT | `/fhir/Encounter/:id` | D (own), A |

> Search lists the newest visit first, visits without a start before all others. `finished` (in `POST` or `PUT`) sets the appointment to `fulfilled` in the same transaction; **409** if that appointment is `cancelled` or `noshow`. A finished encounter can't be reopened or lose its appointment (**400**). Without `appointment` it is a walk-in, allowed for any patient. A linked appointment must be of the same patient and practitioner (**400**) and may have only one encounter (**409**). Someone else's encounter gives **404**.

### MedicationRequest
| Method | Path | Who |
|---|---|---|
| POST | `/fhir/MedicationRequest` | D (own patients), A |
| GET | `/fhir/MedicationRequest/:id` | P (own), D (own patients), A |
| GET | `/fhir/MedicationRequest?patient=&requester=&status=` | P (own only), D (own patients only), A |
| PUT | `/fhir/MedicationRequest/:id` | D (requester), A |

> One medicine per prescription. Doctors see **all** prescriptions of their own patients, also other doctors', plus everything they wrote. New ones must be `active` (**400**). A doctor prescribes only as themself and for their own patients (**403**). A linked encounter must be of the same patient (**400**). In a `PUT` the patient can't change and an ended prescription can't become `active` again (**400**); a doctor who can see it but didn't write it gets **403**, one who can't see it **404**. Search lists the newest first.

### Observation
| Method | Path | Who |
|---|---|---|
| POST | `/fhir/Observation` | D (own patients), A |
| GET | `/fhir/Observation/:id` | P (own), D (own patients), A |
| GET | `/fhir/Observation?patient=&category=&code=&date=&status=` | P (own only), D (own patients only), A |
| PUT | `/fhir/Observation/:id` | D (performer), A. Phase 5: P, only own `preliminary` → `final` (confirm upload) |

> Doctors see **all** results of their own patients, plus everything they recorded. A doctor must be the `performer` and records only for their own patients (**403**). A new result is `preliminary` or `final` (**400**). A linked encounter must be of the same patient (**400**). In a `PUT` the patient can't change, `cancelled` is the end and `final` can't go back to `preliminary` (**400**); a doctor who can see it but didn't record it gets **403**, one who can't see it **404**. Search lists the newest first.

## Uploads and insights (`/api`), Phase 5+

| Method | Path | Who | Description |
|---|---|---|---|
| POST | `/api/uploads/lab-report` | P | multipart `file` (PDF with text, max 5 MB; no photos yet) and `sampleDate` (YYYY-MM-DD, not in the future). **202** with the upload, status `pending`. **400** no file or bad date, **413** too large, **415** not a PDF. |
| GET | `/api/uploads` | P (own) | The last 50 uploads, newest first: `id`, `status`, `sampleDate`, `createdAt`. |
| GET | `/api/uploads/:id` | P (own) | `status`, `error`, `sampleDate`, `unmatched` lines and the linked Observations. **404** also for someone else's. |
| POST | `/api/uploads/:id/confirm` | P (own) | Body `{ "observationIds": [...] }`: these become `final`, the others `cancelled`, the upload `confirmed`. **400** an id of something else, **404** not yours, **409** nothing to confirm (any more). |
| GET | `/api/insights/trends?code=1558-6` | P (own), D, A | Trend summary from FastAPI, `final` results only. D and A must add `patient=<id>`. Blood pressure: `8480-6` or `8462-4`. **503** if FastAPI is down. |

## Response examples

Create appointment:
```http
POST /fhir/Appointment
Content-Type: application/fhir+json

{
  "resourceType": "Appointment",
  "status": "booked",
  "start": "2026-12-20T04:00:00Z",
  "end": "2026-12-20T04:20:00Z",
  "participant": [
    { "actor": { "reference": "Patient/<id>" }, "status": "accepted" },
    { "actor": { "reference": "Practitioner/<id>" }, "status": "accepted" }
  ]
}
```
→ `201 Created`, `Location: /fhir/Appointment/<new-id>`, body = saved resource with `id` and `meta`.

Slot taken:
→ `409 Conflict` with `OperationOutcome` (`code: "conflict"`).

Patient or practitioner doesn't exist, `status` isn't `booked`, or `start` is in the past:
→ `400 Bad Request`.

## Status codes

| Code | When |
|---|---|
| 200 | Read, search, update OK |
| 201 | Created |
| 400 | Invalid body or search params |
| 401 | Missing/invalid token |
| 403 | Logged in but not allowed |
| 404 | Resource not found (also used when a patient asks for another patient's data, to avoid leaking existence) |
| 409 | Conflict (slot taken, version mismatch) |
