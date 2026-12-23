# CLAUDE.md

This file is read by Claude Code at the start of every session. Keep it short and current.

## Project

**FHIR Patient Portal**: a patient portal where patients book appointments with doctors and view their prescriptions and lab results. The backend stores and serves data as **FHIR R4** resources.

The project has two goals, in this order:
1. **Learning.** The developer (Farhan) knows React, Next.js, Angular and some Python/Node, and is **learning NestJS** through this project. FHIR and FastAPI are also new.
2. **Portfolio.** It should be a clean, well-documented, open-source project suitable for a health-tech CV.

## Learning mode (important)

This is a learning project. When working here:
- **Explain before you write.** For any new NestJS concept (module, provider, guard, interceptor, pipe, etc.), give a 2–4 sentence explanation first, and relate it to Angular where it applies.
- **Small steps.** Implement one feature at a time. Do not scaffold whole phases in one go.
- **Let Farhan write code when asked.** If he says "I'll write it", give hints, the file to edit and the expected shape, not the full solution. Review his code afterwards.
- **Point to the docs.** Link the relevant section of docs.nestjs.com or hl7.org/fhir/R4 when introducing something.
- **No magic.** Avoid clever abstractions and code generators beyond the Nest CLI. Readable code beats short code.
- After finishing a step, update the checklist in `docs/ROADMAP.md` and add a line to `docs/LEARNING_LOG.md` if a new concept was introduced.
- Write the full lesson (terms, concept, code walkthrough, revision boxes, exercise, check-yourself questions) to `docs/lessons/NN-topic.md` and add it to `docs/lessons/README.md`. The folder is git-ignored on purpose (private notes): never commit it.
- At the end of a session, update `HANDOFF.md` (state, uncommitted work, next step).

## Stack

| Part | Tech |
|---|---|
| Main API | NestJS 12 (TypeScript, ESM), Node.js LTS; Vitest + oxlint + Prettier (see ADR-009) |
| Database | PostgreSQL + Prisma |
| FHIR types | `@medplum/fhirtypes` (types only, no Medplum server) |
| Auth | JWT via `@nestjs/jwt` + Passport, role-based guards |
| Jobs | `@nestjs/schedule` (cron) + BullMQ on Redis |
| Python service | FastAPI (Python 3.12) for lab-report parsing and insights |
| Frontend | Next.js (App Router) + Tailwind |
| Local infra | Docker Compose (postgres, redis) |

## Repository layout

```
fhir-patient-portal/
├── apps/
│   ├── api/            # NestJS backend (main API, FHIR endpoints)
│   └── web/            # Next.js frontend
├── services/
│   └── insights/       # FastAPI service (Python)
├── docs/               # All project documentation
├── docker-compose.yml
├── CLAUDE.md
└── README.md
```

## Commands

```bash
# Infra
docker compose up -d postgres redis

# API (apps/api)
npm run start:dev          # dev server on :3001
npm run test               # unit tests (Vitest)
npm run test:e2e           # e2e tests
npx prisma migrate dev     # create/apply migration
npx prisma studio          # inspect DB
npm run seed               # fake users (local DB only, safe to run twice)

# Web (apps/web)
npm run dev                # :3000

# Insights (services/insights)
uvicorn app.main:app --reload --port 8000
pytest
```

## Conventions

- **FHIR base path:** all FHIR endpoints live under `/fhir` (e.g. `GET /fhir/Patient/:id`). Non-FHIR endpoints (auth, uploads) live under `/api`.
- **Content type:** FHIR responses use `application/fhir+json`.
- **Errors:** FHIR endpoints return an `OperationOutcome` resource on error (a global exception filter handles this). See `docs/FHIR_GUIDE.md`.
- **Search results:** returned as a `Bundle` of type `searchset`.
- **IDs:** server-assigned UUIDs. Every resource gets `meta.versionId` and `meta.lastUpdated`.
- **One Nest module per FHIR resource:** `patient/`, `practitioner/`, `appointment/`, `encounter/`, `medication-request/`, `observation/`. Each has controller, service and DTOs, plus a mapper between Prisma rows and FHIR JSON.
- **Naming:** files in kebab-case (`medication-request.service.ts`), classes in PascalCase.
- **Tests:** every service gets a unit test; every controller gets at least one e2e test. Vitest: use `vi.fn()`, not `jest.fn()`.
- **ESM:** relative imports end in `.js` (`./app.service.js`); use `import.meta.dirname`, not `__dirname`.
- **Commits:** Conventional Commits (`feat(patient): add search by name`).
- **Secrets:** only in `.env` (never committed). Keep `.env.example` updated.

## Access rules (enforce in guards and services)

- `patient` role: read/update **own** Patient; read own Appointments, MedicationRequests, Observations, Encounters; create/cancel own Appointments.
- `practitioner` role: read patients they have appointments with; create Encounters, MedicationRequests and Observations for those patients.
- `admin` role: full access.

## Do not

- Do not use real patient data anywhere. Use seed data with fake names.
- Do not copy code from AGPL projects (Ghostfolio, Twenty, Immich). Medplum (Apache 2.0) may be used as a reference for FHIR shapes.
- Do not try to build a full certified FHIR server. Support only the resources and search parameters listed in `docs/FHIR_GUIDE.md`.
- Do not add the FastAPI service before Phase 5 in the roadmap.

## Docs to read first

- `docs/PROJECT_BRIEF.md`: what and why
- `docs/ROADMAP.md`: current phase and next tasks
- `docs/ARCHITECTURE.md`: how the pieces connect
- `docs/FHIR_GUIDE.md`: supported resources, shapes, search params
- `docs/DATA_MODEL.md`: Prisma schema plan
- `docs/API_SPEC.md`: endpoint list
- `docs/FASTAPI_SERVICE.md`: Python service spec
- `docs/DECISIONS.md`: why things are the way they are
