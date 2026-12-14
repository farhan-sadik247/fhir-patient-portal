# Project Brief

## One-line summary

A FHIR-based patient portal where patients manage appointments, prescriptions and lab results, built to learn NestJS and healthcare data standards.

## Why this project

- **Learn NestJS properly**: modules, DI, guards, interceptors, pipes, queues, testing.
- **Learn FHIR**: the standard health systems use to exchange data. Rare skill in the local market, valuable for health-tech roles.
- **Learn service-to-service design**: a NestJS API working with a FastAPI Python service.
- **Portfolio**: a real, documented, open-source project in the same domain as my job (healthcare web apps).

## Users

| User | What they do |
|---|---|
| Patient | Signs up, keeps profile, books/cancels appointments, sees prescriptions and lab results, uploads lab reports, gets reminders |
| Practitioner (doctor) | Sees their appointments, records visits (Encounter), prescribes (MedicationRequest), adds results (Observation) |
| Admin | Manages practitioners and users, sees everything |

## Core user stories (MVP)

1. As a patient, I can register and log in.
2. As a patient, I can view and edit my profile (a FHIR `Patient`).
3. As a patient, I can see a list of doctors and book an available slot.
4. As a patient, I can see my upcoming and past appointments and cancel upcoming ones.
5. As a practitioner, I can see my appointments for the day.
6. As a practitioner, after a visit, I can record an encounter, write a prescription and add lab results.
7. As a patient, I can see my active prescriptions and my lab results.
8. As a patient, I get a reminder before an appointment and at medicine dose times.

## Stretch goals

- Upload a lab report (PDF/image). The FastAPI service extracts values into `Observation` resources for the patient to confirm.
- Trend charts and simple insights (for example, "fasting glucose has risen in the last 3 readings").
- Duplicate-medicine warning when a practitioner prescribes.
- Deploy on AWS (ECS or EC2 + RDS + ElastiCache).
- Bangla language support in the frontend.

## Out of scope

- Full FHIR server compliance (all resources, all search params, `_include`, history, transactions).
- Billing, insurance, payments.
- Video consultations.
- Real patient data or production use.

## Success criteria

- All MVP stories work end to end with seed data.
- FHIR responses validate against the R4 shape for the supported resources.
- Unit + e2e tests pass in CI (GitHub Actions).
- README lets someone run the project locally in under 10 minutes.
- I can explain every NestJS concept used in the code.
