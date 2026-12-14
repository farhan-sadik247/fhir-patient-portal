# Roadmap

Tick items as they are done. Claude Code should update this file after each completed step.
Each phase lists the **NestJS concepts** it teaches, so learning stays on track.

---

## Phase 0: Setup (2–3 days)
**Learn:** Nest CLI, project structure, `main.ts`, `AppModule`

- [ ] Create monorepo folders (`apps/`, `services/`, `docs/`)
- [ ] `docker-compose.yml` with postgres and redis
- [ ] `nest new api` inside `apps/`
- [ ] `@nestjs/config` with env validation, `.env.example`
- [ ] Prisma init, `PrismaModule` + `PrismaService` (global module)
- [ ] `GET /api/health`
- [ ] ESLint + Prettier, first commit, push to GitHub

## Phase 1: Patient module (week 1–2)
**Learn:** modules, controllers, providers/services, DI, DTOs, `ValidationPipe`, `ParseUUIDPipe`, exception filters, interceptors

- [ ] `@medplum/fhirtypes` installed
- [ ] `fhir/common`: `buildBundle()`, `buildMeta()`, `parseReference()`
- [ ] `FhirExceptionFilter` → `OperationOutcome`
- [ ] `FhirContentTypeInterceptor`
- [ ] Patient Prisma model + migration
- [ ] `PatientMapper` (row ↔ FHIR JSON)
- [ ] `POST /fhir/Patient`, `GET /fhir/Patient/:id`, `PUT /fhir/Patient/:id`
- [ ] Search: `name`, `family`, `given`, `birthdate`, `gender`, `_count`, `_offset`
- [ ] Unit tests for service + mapper, e2e test for controller
- [ ] Swagger set up at `/docs`

## Phase 2: Auth and Practitioner (week 3)
**Learn:** Passport strategies, guards, custom decorators (`@Roles()`, `@CurrentUser()`), `Reflector`

- [ ] User model, bcrypt password hashing
- [ ] Register (patient) and login, JWT
- [ ] `JwtAuthGuard` global, `@Public()` decorator for open routes
- [ ] `RolesGuard` + `@Roles()`
- [ ] Practitioner module (same pattern as Patient)
- [ ] Admin endpoint to create practitioner accounts
- [ ] Ownership checks in Patient service (patient sees only self)
- [ ] Seed script with fake users

## Phase 3: Appointments and Encounters (week 4)
**Learn:** transactions with Prisma, business rules in services, custom validation

- [ ] Appointment module, overlap check (409 on conflict)
- [ ] Slots helper endpoint
- [ ] Patient cancel flow
- [ ] Encounter module; finishing an encounter sets appointment `fulfilled` (in one transaction)
- [ ] Search by `patient`, `practitioner`, `date` (with `ge`/`le`), `status`
- [ ] Tests for overlap and access rules

## Phase 4: Prescriptions, Results and Reminders (week 5–6)
**Learn:** `@nestjs/schedule` cron, BullMQ producers and processors, event emitter

- [ ] MedicationRequest module with `dosageInstruction.timing`
- [ ] Observation module (lab + vital signs, BP with components)
- [ ] DoseReminder generation when a prescription is created/updated
- [ ] Cron: every 5 min, queue due reminders
- [ ] BullMQ `reminders` queue + processor (log/email first)
- [ ] Appointment reminders (24h and 1h before)
- [ ] Tests for dose-time calculation

## Phase 5: FastAPI service (week 7–8)
**Learn:** service-to-service calls with `@nestjs/axios`, file uploads with Multer, queue-based workflows

- [ ] `services/insights` FastAPI skeleton + API key + `/health`
- [ ] Upload endpoint in NestJS + `UploadJob` model
- [ ] `lab-report` queue + processor that calls FastAPI
- [ ] FastAPI v1 rule-based parsing with LOINC map
- [ ] Review/confirm flow (`preliminary` → `final`)
- [ ] `/insights/trends` endpoint + NestJS proxy
- [ ] pytest for parser with fake fixture reports

## Phase 6: Frontend (week 9–10)
- [ ] Next.js app with Tailwind, auth (token in httpOnly cookie via route handler)
- [ ] Patient: dashboard, profile, book appointment, my appointments, prescriptions, results, upload
- [ ] Practitioner: today's appointments, patient view, record encounter / prescription / result
- [ ] Charts for trends

## Phase 7: Ship it (week 11–12)
- [ ] Dockerfiles for api, web, insights
- [ ] GitHub Actions: lint, test, build
- [ ] Deploy (AWS: EC2 or ECS + RDS + ElastiCache + S3)
- [ ] README screenshots + short demo video
- [ ] Add project to CV

---

## Current phase

**Phase 0**: next step: create folders and `docker-compose.yml`.
