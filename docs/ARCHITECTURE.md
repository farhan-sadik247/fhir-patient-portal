# Architecture

## Overview

```
┌──────────────┐        HTTPS (JSON)         ┌───────────────────────────┐
│  Next.js web │ ──────────────────────────▶ │       NestJS API          │
│  (apps/web)  │ ◀────────────────────────── │       (apps/api)          │
└──────────────┘                             │                           │
                                             │  /api/*   auth, uploads   │
                                             │  /fhir/*  FHIR resources  │
                                             └─────┬───────────┬─────────┘
                                                   │           │
                                         Prisma    │           │ BullMQ jobs
                                                   ▼           ▼
                                           ┌────────────┐  ┌────────┐
                                           │ PostgreSQL │  │ Redis  │
                                           └────────────┘  └───┬────┘
                                                               │ worker in NestJS
                                                               │ calls over HTTP
                                                               ▼
                                                   ┌──────────────────────┐
                                                   │  FastAPI insights    │
                                                   │  (services/insights) │
                                                   └──────────────────────┘
```

- The **frontend only talks to NestJS**. It never calls FastAPI directly.
- **NestJS owns all data.** FastAPI is stateless: it receives input, returns results, and NestJS saves them.
- **Long tasks go through a queue.** Lab-report parsing and reminder sending run as BullMQ jobs so API requests return quickly.

## NestJS module structure (apps/api/src)

```
src/
├── main.ts
├── app.module.ts
├── config/                 # @nestjs/config setup, env validation
├── prisma/                 # PrismaModule + PrismaService (global)
├── auth/                   # register, login, JWT strategy, guards, @Roles()
├── admin/                  # admin-only endpoints (create practitioner accounts)
├── users/                  # User accounts (linked to Patient or Practitioner)
├── fhir/
│   ├── common/             # Bundle builder, OperationOutcome filter, meta helper,
│   │                       # FHIR content-type interceptor, search param parser
│   ├── patient/
│   ├── practitioner/
│   ├── appointment/
│   ├── encounter/
│   ├── medication-request/
│   └── observation/
├── reminders/              # cron jobs + BullMQ producers/processors
├── uploads/                # lab report upload, sends job to insights queue
└── insights/               # HTTP client for FastAPI service + job processor
```

Each FHIR resource module contains:
```
patient/
├── patient.module.ts
├── patient.controller.ts   # routes under /fhir/Patient
├── patient.service.ts      # business logic + access checks
├── patient.mapper.ts       # Prisma row <-> FHIR Patient JSON
├── patient.schema.ts       # request body validation (Zod, ADR-012)
└── patient.service.spec.ts
```

## Request lifecycle (what runs, in order)

1. **Middleware**: request logging.
2. **Guards**: `JwtAuthGuard` (logged in?) → `RolesGuard` (right role?).
3. **Interceptors (before)**: none needed at first.
4. **Pipes**: global `StandardSchemaValidationPipe` checks bodies against Zod schemas (`@Body({ schema })`); `ParseUUIDPipe` on `:id`.
5. **Controller → Service**: business logic, ownership checks, Prisma calls.
6. **Interceptors (after)**: `FhirContentTypeInterceptor` sets `application/fhir+json`.
7. **Exception filters**: `FhirExceptionFilter` turns errors into `OperationOutcome` for `/fhir/*` routes.

## Key flows

### Book an appointment
1. Patient gets free times from `GET /api/practitioners/:id/slots?date=`.
2. Patient calls `POST /fhir/Appointment` with practitioner, start and end.
3. Service inserts it with status `booked`. A database constraint refuses an overlapping `booked` appointment for that practitioner, which becomes a 409 (ADR-014).
4. The same cron job as below queues a reminder 24h and 1h before the start. Nothing is scheduled at booking, so cancelling or moving needs no extra work.

### Medicine reminders
1. When a `MedicationRequest` with `dosageInstruction.timing` is created, the service calculates the dose times and saves them as `DoseReminder` rows.
2. A cron job (every 5 minutes) finds what is due and not sent, and adds it to the `reminders` queue (ids only, no health data in Redis).
3. The reminder processor marks the reminder as sent, then sends it (a log line for now; email, push or SMS later). A failed job is tried 3 times. Nothing is sent more than 1 hour late.

### Lab report upload (Phase 5)
1. Patient uploads a file to `POST /api/uploads/lab-report`.
2. NestJS stores the file (local disk first, S3 later), creates an `UploadJob` row with status `pending`, adds a job to the `lab-report` queue.
3. Processor sends the file to FastAPI `POST /parse/lab-report`.
4. FastAPI returns a list of FHIR `Observation` drafts.
5. NestJS saves them with status `preliminary` and marks the job `needs_review`.
6. Patient reviews and confirms; status becomes `final`.

If FastAPI is down, the job is tried 3 times. If it refuses the file (4xx), the upload is `failed` at once, with a reason. A result gets the report's collection date, or else the `sampleDate` the patient entered, as the start of that day in Dhaka.

## Environment variables (apps/api/.env)

```
DATABASE_URL=postgresql://portal:portal@localhost:5432/portal
REDIS_HOST=localhost
REDIS_PORT=6379
JWT_SECRET=<random, 32+ characters; see .env.example>
JWT_EXPIRES_IN=1h
INSIGHTS_URL=http://localhost:8000
INSIGHTS_API_KEY=change-me
UPLOAD_DIR=./uploads
PORT=3001
```

## Deployment (later)

- Docker images for `api`, `web`, `insights`.
- AWS: ECS Fargate (or one EC2 to start), RDS PostgreSQL, ElastiCache Redis, S3 for uploads.
- GitHub Actions: lint → test → build images.
