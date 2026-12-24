# Handoff: where we stopped

**Last session:** 2026-12-24
**Current phase:** Phase 6 (Frontend). Phase 5 is done and its tests pass.
**Next step:** click through the doctor pages (Lessons 67–68, steps in section 4) and tick them in the roadmap. Then Phase 7, Lesson 69: GitHub Actions
**Lesson links:** `docs/lessons/` is private (git-ignored since 2026-12-23), so links to it only work on Farhan's computer.

Read this first, then say to Claude: **"/next-step"** (or "continue from HANDOFF.md").

---

## 1. Start of day checklist

```bash
# 1. Open Docker Desktop and wait until it says "Engine running"
#    (if you skip this: "failed to connect to the docker API at npipe:..." error)

# 2. Start the database and Redis (from the repo root)
docker compose up -d
docker compose ps            # both should say (healthy)

# 3. Start the API in watch mode
cd apps/api
npm run start:dev            # logs "Connected to PostgreSQL", then http://localhost:3001 → "Hello World!"
                             # API docs: http://localhost:3001/docs
```

The API now **needs Postgres running** to start (Lesson 04). No Docker = "Cannot connect to PostgreSQL" error.

New machine or fresh clone? In `apps/api`: `cp .env.example .env`, then `npm install` (it also runs `prisma generate`).

End of day: `docker compose down` (keeps your data).

---

## 2. What's done

| Step | Status | Lesson notes |
|---|---|---|
| Docs cleaned up and moved to the repo root | ✅ | (none) |
| Git repo created, pushed to GitHub (`main`) | ✅ | (none) |
| Monorepo folders `apps/`, `services/`, `docs/` + `.gitignore` | ✅ committed | [00 Stack overview](docs/lessons/00-stack-overview.md) |
| `docker-compose.yml` with Postgres 17 + Redis 7 | ✅ committed | [01 Docker and Compose](docs/lessons/01-docker-compose.md) |
| `nest new api` in `apps/api` (port 3001) | ✅ committed | [02 First NestJS project](docs/lessons/02-nest-first-project.md) |
| `@nestjs/config` + Zod env validation, `.env.example` | ✅ committed | [03 Config and env validation](docs/lessons/03-config-and-env-validation.md) |
| Prisma 7.10.1 init, `PrismaModule` + `PrismaService` (global) | ✅ committed | [04 Prisma setup](docs/lessons/04-prisma-setup.md) |
| `GET /api/health` (`HealthModule`, 503 when Postgres is down) | ✅ committed | [05 Health endpoint](docs/lessons/05-health-endpoint.md) |
| oxlint + Prettier clean, root `.gitattributes` (LF everywhere), `format:check` script | ✅ committed (Phase 0 done) | [06 Lint, format, line endings](docs/lessons/06-lint-and-format.md) |
| `@medplum/fhirtypes` `^5.2.20` installed (devDependency), FHIR_GUIDE says `import type` | ✅ committed | [07 FHIR resources and fhirtypes](docs/lessons/07-fhir-resources-and-fhirtypes.md) |
| `fhir/common` helpers `buildMeta()`, `buildBundle()`, `parseReference()` (plain functions + 19 unit tests); FHIR_GUIDE: absolute `fullUrl` | ✅ committed | [08 FHIR common helpers](docs/lessons/08-fhir-common-helpers.md) |
| `FhirExceptionFilter` (global via `APP_FILTER`, `/fhir/*` only) + `buildOperationOutcome()`; 2 new e2e tests | ✅ committed | [09 Exception filters](docs/lessons/09-exception-filters.md) |
| `FhirContentTypeInterceptor` (global via `APP_INTERCEPTOR`), shared `isFhirPath()`, e2e with a test-only `/fhir/Test` controller | ✅ committed | [10 Interceptors](docs/lessons/10-interceptors.md) |
| `Patient` Prisma model (JSONB + search columns), first migration `20261216074615_add_patient` applied | ✅ committed | [11 Prisma migrations](docs/lessons/11-prisma-migrations.md) |
| `toFhirPatient()` / `toPatientData()` in `fhir/patient/patient.mapper.ts` (plain functions + 13 unit tests) | ✅ committed | [12 Patient mapper](docs/lessons/12-patient-mapper.md) |
| `PatientService` (`create`, `findById`, `update` with atomic `versionId` increment, P2025 → 404) + `PatientModule` (imported by `AppModule`), 6 unit tests, checked against the real DB | ✅ committed | [13 PatientService](docs/lessons/13-patient-service.md) |
| `PatientController`: `POST` (201 + `Location`), `GET /:id`, `PUT /:id` (id rule); `ParseUUIDPipe`; `application/fhir+json` body-parser middleware; `FHIR_BASE_URL` env; `express` as direct dependency; 7 unit + 9 e2e tests | ✅ committed | [14 PatientController](docs/lessons/14-patient-controller.md) |
| Search parsing: `fhir/common/search-params.ts` (AND/OR, string modes, date prefixes → `{gte, lt}`, paging) + `parsePatientSearch()`; FHIR_GUIDE search rules; 52 unit tests | ✅ committed | [15 FHIR search params](docs/lessons/15-fhir-search-params.md) |
| `GET /fhir/Patient` search: `buildPatientWhere()` (`:exact` via JSONB `@>`, LIKE escaping), `buildSearchLinks()`, `PatientService.search()` (`$transaction`, stable order), controller `@Query()` → Bundle; 21 unit + 23 e2e tests | ✅ committed | [16 Patient search](docs/lessons/16-patient-search.md) |
| Swagger at `/docs` (`/docs-json` for the OpenAPI JSON): `setupSwagger()` in `src/swagger.ts`, `@Api*` decorators on Patient + Health, typed examples in `patient.examples.ts`; 3 e2e tests | ✅ committed | [17 Swagger](docs/lessons/17-swagger.md) |
| Body validation: `patientSchema` (Zod, `looseObject`, required `name`/`gender`/`birthDate`, real partial dates) + global `StandardSchemaValidationPipe` (`APP_PIPE`), `@Body({ schema })`, `assertPatient()` removed, compile-time schema ↔ fhirtypes check; ADR-012; 25 unit + 3 new e2e tests. **Phase 1 done** | ✅ committed | [18 Body validation](docs/lessons/18-body-validation.md) |
| `Role` enum + `User` model (unique email, argon2id `passwordHash`, optional one-to-one `patientId`), migration `20261217144210_add_user`; `hashPassword`/`verifyPassword`; `UsersService` (`create` with P2002 → 409, `findById` without hash, `findByEmailForLogin`) + `UsersModule` (no controller); ADR-013; 11 unit + 3 DB tests | ✅ committed | [19 Users and password hashing](docs/lessons/19-users-and-password-hashing.md) |
| `POST /api/auth/register` (Patient + User in one `$transaction`, 201 + token) and `POST /api/auth/login` (200 + token; same 401 + dummy hash for unknown email); `@nestjs/jwt` via `registerAsync`; `JWT_SECRET`/`JWT_EXPIRES_IN` env; optional `tx` on `PatientService.create`/`UsersService.create`; 8 unit + 6 e2e tests | ✅ committed | [20 Register, login and JWT](docs/lessons/20-register-login-jwt.md) |
| Global `JwtAuthGuard` (Passport `JwtStrategy`) + `@Public()`; global `RolesGuard` + `@Roles()`, set on the Patient routes; `@CurrentUser()`; `GET /api/auth/me`; Swagger Authorize button; 12 unit + 23 e2e tests | ✅ committed | [21 Guards](docs/lessons/21-guards-jwt-and-roles.md) |
| Ownership: patients read/update only their own Patient (`assertMayAccess()` in `PatientService`, `user` is a required parameter, 403 before the query); 3 unit + 3 e2e tests | ✅ committed | [22 Ownership checks](docs/lessons/22-ownership-checks.md) |
| Practitioner module: model + migration `20261218125557_add_practitioner`, `GET /:id`, search (`_id`, `name`, `active`), `PUT` (self or admin), `practitionerId` in the token; shared code in `fhir/common`; 38 unit + 16 e2e tests | ✅ committed | [23 Practitioner module](docs/lessons/23-practitioner-module.md) |
| `POST /api/admin/practitioners` (admin only): Practitioner + User in one transaction, admin-set first password; `AdminModule`; 5 unit + 6 e2e tests | ✅ committed | [24 Admin endpoint](docs/lessons/24-admin-practitioner-accounts.md) |
| `npm run seed` (`prisma/seed.ts`, run by `tsx`): 1 admin, 3 doctors, 10 patients, skipped if the email exists; local database only; `SEED_PASSWORD` env; 19 unit tests. **Phase 2 done** | ✅ committed | [25 Seed script](docs/lessons/25-seed-script.md) |
| `Appointment` model + migration `20261219132839_add_appointment`: required links to Patient and Practitioner (`Restrict`), indexes `[practitionerId, start]` and `[patientId, start]`; no module yet. Also fixed a flaky e2e test (total patient count) | ✅ committed | [26 Appointment table](docs/lessons/26-appointment-model.md) |
| Appointment schema + mapper: `fhirInstant`, end after start, exactly one patient and one practitioner | ✅ committed | [27 Schema and mapper](docs/lessons/27-appointment-schema-and-mapper.md) |
| `POST /fhir/Appointment` (patient for self, admin for anyone); exclusion constraint in migration `20261219133529_prevent_double_booking` → 409; unknown person → 400 | ✅ committed | [28 Booking](docs/lessons/28-booking-without-double-booking.md) |
| `GET /fhir/Appointment/:id` and search (`_id`, `patient`, `practitioner`, `date`, `status`), limited by `visibleTo(user)` | ✅ committed | [29 Read and access](docs/lessons/29-appointment-read-and-access.md) |
| `GET /api/practitioners/:id/slots?date=` (`src/slots/`). Lessons 27–30 add 69 unit + 17 e2e tests | ✅ committed | [30 Slots](docs/lessons/30-slots-endpoint.md) |
| `PUT /fhir/Appointment/:id`: patient cancels before the start, practitioner changes status only, admin anything; `versionId` check → 409. 12 unit + 3 e2e tests | ✅ committed | [31 Cancel](docs/lessons/31-cancel-and-update-appointment.md) |
| `Encounter` model + migration `20261222084511_add_encounter`: links to Patient and Practitioner, optional `@unique` `appointmentId`; no module yet | ✅ committed | [32 Encounter table](docs/lessons/32-encounter-table.md) |
| Encounter schema + mapper (`src/fhir/encounter/`), `hasExactlyOne`/`isReferenceTo` shared in `datatypes.schema.ts`; no routes yet | ✅ committed | [33 Schema and mapper](docs/lessons/33-encounter-schema-and-mapper.md) |
| `POST /fhir/Encounter` and `GET /:id`; appointment must match both people; `visibleTo` and `uniqueViolationIndex` moved to `fhir/common`. 13 unit + 6 e2e tests | ✅ committed | [34 Create and read](docs/lessons/34-encounter-create-and-read.md) |
| `PUT /fhir/Encounter/:id`; `finished` → appointment `fulfilled` in one transaction (`AppointmentService.fulfil()`, exported). 14 unit + 5 e2e tests | ✅ committed | [35 Finish a visit](docs/lessons/35-finish-encounter-transaction.md) |
| `GET /fhir/Encounter` search (`_id`, `patient`, `practitioner`, `date`, `status`), newest first, no start at the top. 6 unit + 4 e2e tests. **Encounter module done** | ✅ committed | [36 Encounter search](docs/lessons/36-encounter-search.md) |
| Practitioners read and search only their own patients (`patientsVisibleTo()` in `patient-where.ts`). 4 unit + 6 e2e tests | ✅ committed | [37 Own patients](docs/lessons/37-practitioners-own-patients.md) |
| Patients can only book an exact slot (`isSlot()` in `slots.ts`), admins any future time. 9 unit + 1 e2e tests | ✅ committed | [38 Slots only](docs/lessons/38-patients-book-slots-only.md) |
| `npm run seed` also creates 9 appointments and 4 visits (one a walk-in), dates relative to today; skipped if the seeded doctors have any. 13 unit tests. **Phase 3 done** | ✅ committed | [39 Seed visits](docs/lessons/39-seed-appointments-and-visits.md) |
| `MedicationRequest` model + migration `20261223153252_add_medication_request`: links to Patient and Practitioner (`requesterId`), optional `encounterId` (one visit, many prescriptions); no module yet | ✅ committed | [40 Prescription table](docs/lessons/40-medication-request-table.md) |
| MedicationRequest schema + mapper (`src/fhir/medication-request/`), strict `timing.repeat`; `referenceTo` shared in `datatypes.schema.ts`; no routes yet. 34 unit tests | ✅ committed | [41 Schema and mapper](docs/lessons/41-medication-request-schema-and-mapper.md) |
| `POST /fhir/MedicationRequest` and `GET /:id`; `prescriptionsVisibleTo()` built on `patientsVisibleTo()` | ✅ committed | [42 Prescribe and read](docs/lessons/42-prescribe-and-read.md) |
| `PUT` (requester or admin, no reactivating) and search (`_id`, `patient`, `requester`, `status`), newest first. Lessons 42–43 add 30 unit + 10 e2e tests. **MedicationRequest module done** | ✅ committed | [43 Change and search](docs/lessons/43-change-and-search-prescriptions.md) |
| `Observation` model + migration `20261223155631_add_observation`: patient required; `code` (LOINC), `performerId`, `encounterId` optional; index `[patientId, code, effectiveDate]` | ✅ committed | [44 Observation table](docs/lessons/44-observation-table.md) |
| Observation schema + mapper (`src/fhir/observation/`, `loinc.ts`): exactly one result form, blood pressure needs both parts; no routes yet. 36 unit tests | ✅ committed | [45 Schema and mapper](docs/lessons/45-observation-schema-and-mapper.md) |
| `POST /fhir/Observation` and `GET /:id`; `assertOwnPatient()` and `assertEncounterOfPatient()` shared in `fhir/common/write-checks.ts` | ✅ committed | [46 Record and read](docs/lessons/46-record-and-read-results.md) |
| `PUT` (performer or admin, no step back in status) and search (`_id`, `patient`, `category`, `code`, `date`, `status`). Lessons 46–47 add 38 unit + 10 e2e tests. **Observation module done** | ✅ committed | [47 Correct and search](docs/lessons/47-correct-and-search-results.md) |
| `npm run seed` adds prescriptions and results to the seeded visits, checked per visit (`prisma/seed/seed-records.ts`) | ✅ committed | [48 Seed records](docs/lessons/48-seed-prescriptions-and-results.md) |
| `momentsOf()` and `upcomingDoses()` in `src/reminders/dose-times.ts` (pure, no table yet); time helpers moved to `src/common/dhaka-time.ts`; schedules limited to 366 days and 24 times a day | ✅ committed | [49 Dose times](docs/lessons/49-dose-times.md) |
| `DoseReminder` model: `dueAt`, `sentAt`, Cascade with the prescription, unique per moment. Migration `add_dose_reminder` is made by Farhan | ✅ committed | [50 Reminder table](docs/lessons/50-dose-reminder-table.md) |
| `RemindersService.replaceFor()` in the same transaction as `POST`/`PUT` of a prescription; the seed adds reminders too | ✅ committed | [51 Create reminders](docs/lessons/51-create-dose-reminders.md) |
| `ReminderCron` every 5 minutes → `sendDue(now)`: claims, then logs; never more than 1 hour late; off when `NODE_ENV=test` | ✅ committed | [52 Cron job](docs/lessons/52-cron-job.md) |
| BullMQ `reminders` queue; the cron job calls `queueDue()` of both reminder services; job ids prevent duplicates; tests use Redis prefix `test`, the app `portal` | ✅ committed | [53 Queue](docs/lessons/53-queue.md) |
| `ReminderProcessor` → `send()`: claim, `Notifier` (log line), claim given back on failure; 3 attempts; worker off in tests | ✅ committed | [54 Processor](docs/lessons/54-processor-and-retries.md) |
| Appointment reminders 24 h and 1 h before: `AppointmentReminder` holds only sent ones; index `[status, start]`. Migration `add_appointment_reminder` is made by Farhan. **Last part of Phase 4** | ✅ committed | [55 Appointment reminders](docs/lessons/55-appointment-reminders.md) |
| `services/insights`: FastAPI app, `/health`, `X-API-Key` check, settings checked at startup | ✅ committed | [56 FastAPI skeleton](docs/lessons/56-fastapi-skeleton.md) |
| `POST /parse/lab-report`: text PDF → `preliminary` Observation drafts for 8 tests; unclear lines go to `unmatched` | ✅ committed | [57 Parsing](docs/lessons/57-parsing-lab-reports.md) |
| `POST /api/uploads/lab-report` (202) and `GET /api/uploads/:id`; `UploadJob` table, `Observation.uploadJobId`; `FileStorage` (`apps/api/uploads/`, git-ignored). Migration `add_upload_job` is made by Farhan | ✅ tests pass | [58 Uploads](docs/lessons/58-uploading-files.md) |
| `lab-report` queue + `LabReportProcessor`; `InsightsClient` (`@nestjs/axios`); 4xx = `failed` at once, other errors 3 attempts | ✅ tests pass | [59 Calling FastAPI](docs/lessons/59-calling-fastapi-from-a-queue.md) |
| `POST /api/uploads/:id/confirm`: chosen results `final`, the others `cancelled`, once | ✅ tests pass | [60 Confirming](docs/lessons/60-confirming-results.md) |
| `POST /insights/trends` (FastAPI) and `GET /api/insights/trends` (NestJS), `final` results only. **Last part of Phase 5** | ✅ tests pass | [61 Trends](docs/lessons/61-trends.md) |
| `apps/web`: Next.js 16 + Tailwind, starter files taken from `create-next-app` 16.5.3; login, register, logout, menu per role | ✅ works | [62 Next.js and login](docs/lessons/62-nextjs-and-login.md) |
| `/uploads` and `/uploads/[id]`: upload, wait, review, confirm | ✅ works | [63 Upload and review](docs/lessons/63-upload-and-review.md) |
| `/doctors`, `/doctors/[id]`, `/appointments`: find a doctor, free times, book, cancel; `lib/fhir.ts` unpacks Bundles | ✅ works | [64 Booking](docs/lessons/64-booking-appointments.md) |
| `GET /api/uploads` (own list); `/dashboard`, `/prescriptions`, `/results`, `/results/[code]` with a hand-written SVG chart (`components/trend-chart.tsx`) | ✅ works | [65 Results and charts](docs/lessons/65-results-and-charts.md) |
| `/profile`: read and update your own Patient; `lib/profile.ts` changes only the fields of the form and keeps the rest | ✅ works | [66 Profile](docs/lessons/66-profile.md) |
| Doctor: `/schedule`, `/patients`, `/patients/[id]` and its result history; shared parts in `components/` | 📝 written, types and lint clean, **pages not tried yet** | [67 Schedule and patients](docs/lessons/67-doctor-schedule-and-patients.md) |
| Doctor: `/visits/[id]`: start (also a walk-in), add results and prescriptions, finish; `lib/records.ts` turns forms into FHIR | 📝 written, output checked against the API schemas, **pages not tried yet** | [68 Recording a visit](docs/lessons/68-recording-a-visit.md) |

## 3. What's NOT done yet

### Commits

Since 2026-12-18: **one commit and push after each lesson** (Farhan runs the commands). Check with `git status`.

**Everything up to Lesson 55 is committed; Phase 4 is done** (Farhan ran all tests and the seed on 2026-12-24: all passed). Lessons 56–57 are committed too (38 pytest tests passed on 2026-12-24). Lessons 58–59 passed all tests on 2026-12-24 (679 unit, 170 e2e). Lessons 60–61 too (693 unit, 175 e2e, 54 pytest).

**Tried for real on 2026-12-24:** a PDF through Next.js → NestJS → queue → FastAPI and back works. A real blood count gave 0 results, so the parser now knows 15 more tests (CBC, ESR), ranges by sex and commas in counts. Farhan reported that everything passed.

**Lessons 62–68 (the web app) are committed and pushed.** Farhan reported 62–66 as passed. 67–68 were committed before anyone confirmed trying the pages.

### Access to patients

The old gap (practitioners could read every patient) was closed in Lesson 37. What remains by design: a practitioner who knows a patient's id can record a walk-in and then read that patient. The encounter shows who did it. Think about an audit log before deploying.

### 📝 Homework (optional, before the next lesson)

1. Exercises of [Lesson 27](docs/lessons/27-appointment-schema-and-mapper.md#exercise), [28](docs/lessons/28-booking-without-double-booking.md#exercise), [29](docs/lessons/29-appointment-read-and-access.md#exercise) and [30](docs/lessons/30-slots-endpoint.md#exercise): four lessons were built in one go, so do at least the first exercise of each.
1. [Lesson 26 exercise](docs/lessons/26-appointment-model.md#exercise): match the SQL to the model, break a foreign key in prisma studio, write the overlap condition on paper (useful for Lesson 28).
1. [Lesson 25 "Try it yourself" + exercise](docs/lessons/25-seed-script.md#try-it-yourself): log in as the seeded admin and as Rahim, add an 11th patient.
1. [Lesson 24 "Try it yourself" + exercise](docs/lessons/24-admin-practitioner-accounts.md#try-it-yourself): make yourself an admin in prisma studio, create a doctor, send `role: admin` in the body.
1. [Lesson 23 "Try it yourself" + exercise](docs/lessons/23-practitioner-module.md#try-it-yourself): add a doctor in prisma studio and find them in Swagger; add the `family` search parameter.
1. [Lesson 22 "Try it yourself" + exercise](docs/lessons/22-ownership-checks.md#try-it-yourself): two patients in Swagger; design the Appointment check on paper.
1. [Lesson 21 "Try it yourself" + exercise](docs/lessons/21-guards-jwt-and-roles.md#try-it-yourself): use the Authorize button, get a 401 and a 403 on purpose.
1. [Lesson 20 "Try it yourself" + exercise](docs/lessons/20-register-login-jwt.md#try-it-yourself): register + login with curl, read the token on jwt.io, time unknown vs known email logins, a 10 s token.
1. [Lesson 19 "Try it yourself" + exercise](docs/lessons/19-users-and-password-hashing.md#try-it-yourself): inspect the enum and indexes in `psql`, time a hash, find the salt in a hash string.
1. [Lesson 18 "Try it yourself" + exercise](docs/lessons/18-body-validation.md#try-it-yourself): fix a bad body issue by issue, `z.object` vs `z.looseObject`, write the `class-validator` DTO on paper.
1. [Lesson 17 "Try it yourself" + exercise](docs/lessons/17-swagger.md#try-it-yourself): create and read a patient from Swagger UI, hide `GET /` with `@ApiExcludeController()`, break an example's type on purpose.
1. [Lesson 16 "Try it yourself" + exercise](docs/lessons/16-patient-search.md#try-it-yourself): curl searches, remove `escapeLike` and watch tests fail, write the `@>` SQL yourself.
2. [Lesson 15 exercise](docs/lessons/15-fhir-search-params.md#exercise): predict a `PatientSearch` by hand, `gt1990-12-31`, why `lt` and not `lte`.
3. [Lesson 14 "Try it yourself" + exercise](docs/lessons/14-patient-controller.md#try-it-yourself): curl the endpoints, see what breaks without the middleware / `passthrough`.
4. [Lesson 13 exercise](docs/lessons/13-patient-service.md#exercise): versionId by hand in `psql`, the read-then-write race on paper, what happens without `throw error`.
5. [Lesson 12 exercise](docs/lessons/12-patient-mapper.md#exercise): duplicate names, UTC vs local date parsing, rewrite `toFhirPatient` from memory.
6. [Lesson 11 exercise](docs/lessons/11-prisma-migrations.md#exercise): open `prisma studio`, try a hand-written insert, make and undo a second migration.
7. Review the `fhir/common` folder end to end (Lessons 08–10). It's the base every FHIR module will use.
8. Still open: Lesson 12/11/10/09/08/07/06/05/04/03 exercises, Lesson 01 "Try it yourself", Lesson 02 `GET /ping`, and the **"What it is (my words)"** column in [docs/LEARNING_LOG.md](docs/LEARNING_LOG.md).

---

## 4. Next step in detail: finish Phase 6, start Phase 7

Farhan wants **two or three parts per session, built in one go**, and **runs all commands**. They know Next.js well: explain less there.

- **Try the doctor pages.** Four things must run: `docker compose up -d postgres redis`, the API (3001), FastAPI (8000, only for charts and uploads) and the web app (3000). "The server is not reachable" means that the API is not running.
  1. As Rahim, book a time for today with Dr. Nusrat Karim (or use the walk-in button on Rahim's page).
  2. As Dr. Nusrat, start the visit, add a blood pressure and a prescription. 98.6 as a temperature must be refused.
  3. Finish the visit. The schedule says "Completed", and Rahim sees the result and the prescription.
- **Then Phase 7.** Suggested order: Lesson 69 GitHub Actions (light for the laptop), Lesson 70 Dockerfiles. Farhan has not confirmed this order yet.
- Not in the web app yet: stopping a prescription (exercise in Lesson 68), correcting a result, admin pages.
- The seed has no appointment for today: book one as a patient to try the schedule.
- `PUT /fhir/Patient` has no version check (`If-Match`), so two saves at the same moment: the last one wins. Exercise in Lesson 66.
- `apps/web` has no automated tests yet. Decide: Playwright for the main flows?

**Open questions (nothing is wrong, but decide before deploying):**
- A patient can book two doctors at the same time.
- A practitioner with `active: false` can still be booked through the API (the web app hides them).
- Uploaded PDFs are kept forever; decide when to delete them.

## 5. Decisions made so far (and why)

| Decision | Where recorded |
|---|---|
| The browser talks only to Next.js; token in an httpOnly cookie; plain Tailwind | [ADR-015](docs/DECISIONS.md), [Lesson 62](docs/lessons/62-nextjs-and-login.md) |
| Review page: **nothing ticked at first**, so the patient really checks | [Lesson 63](docs/lessons/63-upload-and-review.md) |
| Results the patient doesn't confirm become `cancelled`; doctors see `preliminary` ones already; trends use only `final` | [Lesson 60](docs/lessons/60-confirming-results.md), [61](docs/lessons/61-trends.md) |
| Uploads: PDF only; the patient enters a **sample date**, used when the report has no clear one, stored as 00:00 in Dhaka | [Lesson 58](docs/lessons/58-uploading-files.md), [59](docs/lessons/59-calling-fastapi-from-a-queue.md) |
| A 4xx from FastAPI is **not tried again**: the upload is `failed` with a reason | [Lesson 59](docs/lessons/59-calling-fastapi-from-a-queue.md) |
| Parser: **fewer, but correct**. The whole line must be understood, units are never converted, only a collection date counts (day first); everything else goes to `unmatched` | [Lesson 57](docs/lessons/57-parsing-lab-reports.md) |
| Python **3.12** in `.venv`, exact versions; text PDFs only (no OCR yet) | [Lesson 56](docs/lessons/56-fastapi-skeleton.md) |
| Appointment reminders are **calculated by the cron job**, not scheduled at booking: cancelling and moving need no extra code. Booked less than 24 h ahead: the 24 h reminder is still sent if it is under 1 hour late | [Lesson 55](docs/lessons/55-appointment-reminders.md) |
| Jobs in Redis hold only ids and times, no names or medicines; a failed send gives the claim back and is tried 3 times | [Lesson 54](docs/lessons/54-processor-and-retries.md) |
| Reminders: claimed **before** sending (a lost one is better than a double dose), never sent more than 1 hour late, no names or medicines in logs, cron off in tests (shared database) | [Lesson 52](docs/lessons/52-cron-job.md) |
| Results: `final` can be corrected or cancelled but not go back to `preliminary`; `cancelled` is the end; only the performer (or an admin) changes one | [Lesson 47](docs/lessons/47-correct-and-search-results.md) |
| `Observation.performerId` (who recorded it) was added to the plan, optional because uploads have none; `code` is optional too (tests without LOINC) | [Lesson 44](docs/lessons/44-observation-table.md) |
| Doctors see **all** prescriptions of their own patients, also other doctors'; only the requester (or an admin) changes one (403 if you can see it, 404 if not); an ended one never becomes `active` again | [Lesson 42](docs/lessons/42-prescribe-and-read.md), [43](docs/lessons/43-change-and-search-prescriptions.md) |
| `timing.repeat` is a **strict** object (unknown fields are a 400), days only, with a required end date; no `timing` = no reminders | [Lesson 41](docs/lessons/41-medication-request-schema-and-mapper.md) |
| Patients book **exact slots only** (400 otherwise); admins may book any future time | [Lesson 38](docs/lessons/38-patients-book-slots-only.md) |
| Finishing a visit whose appointment is `cancelled`/`noshow` is a **409**, not a silent change; a finished encounter can't be reopened or lose its appointment (400) | [Lesson 35](docs/lessons/35-finish-encounter-transaction.md) |
| A practitioner may record a **walk-in for any patient**, and that gives them access to the patient | [Lesson 34](docs/lessons/34-encounter-create-and-read.md) |
| "Own patient" = a **non-cancelled appointment or any recorded visit**; anyone else's is a 404. Doctors can't look up a new walk-in by name: an admin gives the id | [Lesson 37](docs/lessons/37-practitioners-own-patients.md) |
| An Encounter's appointment is **optional** (walk-ins) and **at most one** encounter per appointment (`@unique`) | [Lesson 32](docs/lessons/32-encounter-table.md) |
| Keep NestJS 12 defaults: **Vitest** (not Jest), **oxlint** (not ESLint), **ESM** | [ADR-009](docs/DECISIONS.md) |
| Removed NestJS Observe, `@nestjs/mau`, `deploy` script and generated AI-agent files | ADR-009 |
| **Zod 4** for env validation, with our own `validateEnv()` function | [ADR-010](docs/DECISIONS.md) |
| **Prisma 7.10.1 pinned** (npm `latest` was an 8.0 RC), `pg` driver adapter, generated client git-ignored, `prisma init` agent files removed | [ADR-011](docs/DECISIONS.md) |
| No extra DB GUI (8 GB RAM): use `prisma studio` / `psql` in the container | (not recorded) |
| Root `.gitattributes` with `* text=auto eol=lf` (overrides Git for Windows `autocrlf`); nested `apps/api/.gitattributes` removed | [Lesson 06](docs/lessons/06-lint-and-format.md) |
| `@medplum/fhirtypes` as **devDependency**, always `import type`; ignore Medplum-only types | [ADR-004 update](docs/DECISIONS.md), [Lesson 07](docs/lessons/07-fhir-resources-and-fhirtypes.md) |
| `fhir/common` helpers are **plain functions** (no DI); `fullUrl` **absolute** (`baseUrl` passed in); `parseReference` returns `undefined`, caller decides 400 vs bug; only relative `Type/id` references | [Lesson 08](docs/lessons/08-fhir-common-helpers.md) |
| `FhirExceptionFilter` is **global** (`APP_FILTER`) and **path-based** (`/fhir` and `/fhir/...`), delegates other paths to `super.catch()`; 500s hide details and are logged | [Lesson 09](docs/lessons/09-exception-filters.md) |
| `FhirContentTypeInterceptor` is **global** (`APP_INTERCEPTOR`), same `isFhirPath()` as the filter; always FHIR JSON (`Accept`/`_format` ignored) | [Lesson 10](docs/lessons/10-interceptors.md) |
| `Patient` table: `@db.Uuid` id, `resource` JSONB **without** id/meta, `family`/`given` hold **all** names space-separated, index only on `birthDate` (pg_trgm later if needed), no `telecom` column yet | [Lesson 11](docs/lessons/11-prisma-migrations.md), [DATA_MODEL.md](docs/DATA_MODEL.md) |
| Mapper = **plain functions** `toFhirPatient`/`toPatientData`; FHIR JSON is the source of truth, search columns are lossy copies (never read back); client `id`/`meta` dropped; partial dates stored as start of period (UTC) | [Lesson 12](docs/lessons/12-patient-mapper.md) |
| `PatientService.update` = **one atomic `update`** with `versionId: { increment: 1 }`, P2025 → `NotFoundException`, other errors rethrown; PUT is a full replace; **no update-as-create** (server assigns ids); `PatientModule` exports the service (Auth needs it in Phase 2) | [Lesson 13](docs/lessons/13-patient-service.md) |
| `PatientController` thin: `@Body() body: unknown` + minimal `resourceType` check (DTOs later); PUT body `id` must match URL (else 400); no ETag yet; `Location` absolute from **`FHIR_BASE_URL`** env (not the `Host` header); body parser for `application/fhir+json` as **module middleware** under `fhir/*path`; `express` declared as a direct dependency | [Lesson 14](docs/lessons/14-patient-controller.md) |
| Search: FHIR string default = **start of any word** (spec's starts-with, applied per word because columns hold all names), `:contains`, `:exact`; **unknown params ignored** (lenient) and left out of `self`; bad known values → 400; `_count` capped at 100 (not an error), `_count=0` allowed; dates only `YYYY[-MM[-DD]]` with `eq/gt/lt/ge/le`; non-UUID `_id` → 400; `telecom` not supported yet | [Lesson 15](docs/lessons/15-fhir-search-params.md), [FHIR_GUIDE](docs/FHIR_GUIDE.md) |
| Search query: `:exact` via **JSONB containment** on `resource.name` (not the joined columns); **`escapeLike`** for `%`/`_` (Prisma doesn't escape them); comma-only values ignored (empty `OR` = no rows); `count` + `findMany` in one array `$transaction`; stable order `family, given, id`; `self` from applied params only, `next` only when more results | [Lesson 16](docs/lessons/16-patient-search.md) |
| Swagger at **`/docs`** (outside `/fhir`), always on for now; FHIR bodies described with **typed hand-written examples** (interfaces are erased), no Swagger CLI plugin; `setupSwagger()` shared by `main.ts` and e2e | [Lesson 17](docs/lessons/17-swagger.md) |
| Bodies validated with **Zod schemas** + Nest's built-in **`StandardSchemaValidationPipe`** (global, `APP_PIPE`), `@Body({ schema })`; `z.looseObject` keeps unchecked FHIR fields; no `class-validator`; PUT requires the same fields as POST (full replace) | [ADR-012](docs/DECISIONS.md), [Lesson 18](docs/lessons/18-body-validation.md) |
| **argon2id** for passwords (not bcrypt: OWASP first choice, no 72-byte limit, no install script needed), plain `hashPassword`/`verifyPassword`; `Role` values **lowercase**; `User.patientId` one-to-one with `onDelete: Restrict`; hash hidden with Prisma `omit`; duplicates detected by the unique index (P2002 → 409), never find-then-create | [ADR-013](docs/DECISIONS.md), [Lesson 19](docs/lessons/19-users-and-password-hashing.md) |
| **Register returns a token** (same shape as login); **1 h** tokens, no refresh tokens yet; payload `{ sub, role, patientId }` only; `JWT_SECRET` has no default (32+ chars); Patient + User created in **one interactive transaction** via an optional `tx` param on each service's `create`; login: same 401 message + dummy-hash timing for unknown emails; password 12–128 chars, no composition rules; login rate limiting later | [Lesson 20](docs/lessons/20-register-login-jwt.md) |
| Guards are **global** (`APP_GUARD`, JWT first, then roles) and routes opt out with `@Public()`: closed by default; **Passport** strategy pinned to HS256; guards trust the token and make no DB query (role changes apply when the token expires, max 1 h); `/me` does read the DB; `POST /fhir/Patient` is **admin only**; ownership checks go in services, not guards, with `user` as a **required** parameter, and answer 403 before querying | [Lesson 21](docs/lessons/21-guards-jwt-and-roles.md) |
| Practitioner profiles are readable by **every logged-in user**; updates by the practitioner themself or an admin (allow-list check); **no `POST /fhir/Practitioner`**; code goes to `fhir/common` only when two resources need the same FHIR concept, services/controllers/mappers stay separate (no generic base class) | [Lesson 23](docs/lessons/23-practitioner-module.md) |
| Practitioner accounts are created **only by an admin** (`POST /api/admin/practitioners`), who sets the first password (no change-password or invite flow yet); `@Roles('admin')` on the controller class; the role is never read from the body | [Lesson 24](docs/lessons/24-admin-practitioner-accounts.md) |
| Seed = plain script without Nest, reusing mappers and `hashPassword`; email is the key, existing accounts are **skipped, never overwritten**; refuses `NODE_ENV=production` and any non-localhost database; `SEED_PASSWORD` is not in `envSchema` (the API doesn't need it); new devDependency `tsx` | [Lesson 25](docs/lessons/25-seed-script.md) |
| `Appointment.status` is text, not a Postgres enum (FHIR codes are checked by Zod, like `gender`); exactly one patient and one practitioner per appointment, as foreign keys; overlap protection planned as a Postgres **exclusion constraint** in Lesson 28 | [Lesson 26](docs/lessons/26-appointment-model.md) |
| Double booking is stopped by a Postgres **exclusion constraint**, not a query; the service only translates `23P01` → 409 | [ADR-014](docs/DECISIONS.md), [Lesson 28](docs/lessons/28-booking-without-double-booking.md) |
| Appointments: someone else's is a **404** (access rule is in the `where`), a search for other people's is empty; new ones must be `booked` and in the future, also for admins | [Lesson 29](docs/lessons/29-appointment-read-and-access.md) |
| Slots are calculated, not stored: 20 minutes, 09:00–17:00 Dhaka, every day, the same for all practitioners; under `/api`, not `/fhir` | [Lesson 30](docs/lessons/30-slots-endpoint.md) |
| Health check hand-written (no `@nestjs/terminus`); full path `api/health` on the controller, **no global prefix** (FHIR stays under `/fhir`) | [Lesson 05](docs/lessons/05-health-endpoint.md) |
| API runs on **3001** (Next.js will use 3000); default now lives in `env.schema.ts` | `apps/api/src/config/env.schema.ts` |
| Ports bound to `127.0.0.1` only | `docker-compose.yml` |
| Redis `maxmemory-policy noeviction` (BullMQ needs it) | `docker-compose.yml` |
| `.claude/` stays local (in `.git/info/exclude`, not `.gitignore`) | (not recorded) |
| No Claude co-author lines in commits | (not recorded) |

## 6. Gotchas to remember

- **`next dev` can write an `AGENTS.md`** into `apps/web`; `agentRules` and `agentUpgrade: false` in `next.config.ts` stop it (so no security reminders from Next: run `npm audit`). Don't commit it (ADR-009).
- **Restart `uvicorn` after changing Python code** (or start it with `--reload`).
- **Never use a real lab report** in fixtures or screenshots. Make a fake one with the same layout.
- **The API needs `INSIGHTS_API_KEY`** (32+ characters, the same as in `services/insights/.env`), also for the e2e tests.
- **Run `npm`/`npx` in `apps/api`, not the root.** If `npx` offers to install `prisma`, answer n: wrong folder.
- **Python:** activate `.venv` in every new terminal (`source .venv/Scripts/activate` in Git Bash). FastAPI's `TestClient` needs `httpx2`, not `httpx`.
- **npm 10 crashes** when adding packages to this project (`Cannot read properties of null (reading 'edgesOut')`). Use `npx npm@11 install <pkg>` (that's what we did for `@nestjs/config`, `zod` and Prisma), or upgrade once with `npm install -g npm@11`.
- **Prisma 7, not 6.** Tutorials with `url = env("DATABASE_URL")` in `schema.prisma` or `prisma-client-js` are old. Ours: URL in `prisma.config.ts` + driver adapter. After editing `schema.prisma`, run `npx prisma generate`.
- **Don't run `npm install prisma@latest`.** `latest` is currently an 8.0 release candidate. Upgrade all three Prisma packages together, on purpose.
- **Line endings:** the repo forces LF (`.gitattributes`). If Prettier flags a file you just created, it's probably CRLF from VS Code: switch it to LF in the status bar, or run `npm run format`.
- **e2e tests need Docker running** now (they connect to Postgres).
- **`prisma migrate dev` needs a real terminal** when it has a warning to confirm (it works in yours; Claude's shell used `migrate diff` + `migrate deploy`).
- **Watch mode doesn't watch `.env`.** After editing `.env`, stop `start:dev` (`Ctrl+C`) and start it again.
- **Zod 4, not Zod 3.** Tutorials often show `z.string().url()` and `error.format()`; in Zod 4 it's `z.url()` and `z.prettifyError(error)`.
- **ESM imports end in `.js`** even in `.ts` files: `import { AppService } from './app.service.js'`. Forgetting it gives "Cannot find module".
- **Types are compile-time only.** A body typed `Patient` is still whatever the client sent; validation comes with DTOs later.
- **npm 11 `install-scripts ... allowScripts` warning** about Prisma packages: harmless for now (Prisma's scripts already ran on first install).
- **Errors on `/fhir/*` are OperationOutcome, errors on `/api/*` are Nest JSON.** Both come from one global filter (Lesson 09). Unexpected errors show up in the terminal log, not in the response.
- **Testing `/fhir` behaviour before real FHIR controllers exist:** add a test-only controller in the e2e testing module (see `test/fhir-common.e2e-spec.ts`).
- **Prisma 7: `migrate dev` does not run `generate`.** After a migration, run `npx prisma generate`, or TypeScript won't know the new model.
- **Table names are quoted in `psql`:** `select * from "Patient";`.
- **Vitest, not Jest:** `vi.fn()`, `vi.spyOn()`. Most tutorials online still show Jest, so translate `jest.` → `vi.`.
- **`docs/lessons/` exists only on this computer.** `git clean -fdx` deletes it, and so can checking out a commit from before 2026-12-23 and coming back. Keep a copy elsewhere.
- **Docker says "ports are not available ... forbidden by its access permissions"?** Windows reserved the port. Check with `netsh interface ipv4 show excludedportrange protocol=tcp`. Fixed on 2026-12-23 for 6379 (admin PowerShell: `net stop winnat`, `netsh int ipv4 add excludedportrange protocol=tcp startport=6379 numberofports=1`, `net start winnat`).
- **Port 5432 already in use?** Something else (a local Postgres) is running. Stop it, or change the left side of the port mapping in `docker-compose.yml`.
- **Prisma "not found" differs by method:** `findUnique` returns `null`, `update` throws P2025. A malformed UUID throws P2007 (a 500 until `ParseUUIDPipe` is in place).
- **FHIR clients send `application/fhir+json`:** parsed by the middleware in `AppModule`. In PowerShell, use `curl.exe` (plain `curl` is an alias for `Invoke-WebRequest`).
- **`@Res()` needs `{ passthrough: true }`** if you still want Nest to send your return value.
- **The e2e suite writes to the dev database** (and deletes its own rows afterwards).
- **JavaScript dates:** `Date.UTC(50, 0, 1)` is 1950, and `new Date(Date.UTC(1990, 1, 30))` is quietly March 2. Use `utcDate()` in `search-params.ts`.
- **Prisma `contains`/`startsWith` don't escape `%` and `_`:** use `escapeLike()` (in `patient-where.ts`) for user text.
- **`OR: []` matches nothing, `AND: []` matches everything** in Prisma.
- **Two `Patient` types** (Prisma row vs FHIR resource): always import them with aliases, `PatientRow` and `FhirPatient`.
- **Swagger can't see interfaces** (`FhirPatient`), and `@Query()` with no name gives it nothing: add `@ApiBody`/`@ApiQuery` by hand. Swagger decorators never validate input.
- **No `{ schema }`, no validation.** `@Body() body: FhirPatient` alone checks nothing at runtime; it must be `@Body({ schema: patientSchema })`.
- **`z.object` drops unknown keys;** use `z.looseObject` for FHIR. Zod 4 uses `{ error: '...' }`, not Zod 3's `{ message }`.
- **Prisma 7 + driver adapter: P2002 has no `meta.target`.** The violated index is in `meta.driverAdapterError.cause.constraint.index` (see `uniqueViolationIndex()` in `fhir/common/prisma-errors.ts`).
- **Vitest hides `console.log` here.** To peek at a value in a throwaway test, use a failing `expect(value).toBe('x')` and read "Received".
- **psql user/db are `portal`/`portal`:** `docker compose exec postgres psql -U portal -d portal`.
- **`npm audit` shows 5 dev-tool warnings** (Prisma CLI config via `effect`, `@nestjs/cli` via `minimatch`). Not from our runtime deps; wait for a deliberate Prisma upgrade (ADR-011). Don't run `npm audit fix --force`.
- **`JWT_SECRET` is required** (32+ chars). Fresh clone: `cp .env.example .env`, then generate one: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.
- **Inside `$transaction(async (tx) => ...)`, pass `tx`** to every query. A query on the normal client runs outside the transaction and is not rolled back.
- **Deleting test users:** `Appointment` and `User` rows before their `Patient` (`onDelete: Restrict`).
- **e2e files run in parallel on one database:** never assert on a total row count, only on your own rows (Lesson 26).
- **Prisma: `{ patientId: undefined }` means no filter**, so it returns everyone's rows. Use `visibleTo(user)` for appointments.
- **Some rules are only in SQL** (no double booking, end after start). Look in the `prevent_double_booking` migration, not in `schema.prisma`.
- **Every new route needs a token by default.** Add `@Roles()` (without it, any logged-in user may call it) or `@Public()`. In e2e tests, use `loginAs(app, 'admin')` from `test/auth-helper.ts`.
- **Admin login:** `npm run seed`, then `admin@portal.test` with `SEED_PASSWORD` from `.env`. Changing `SEED_PASSWORD` later does not change existing accounts.
- **Prisma 7 never seeds by itself:** `migrate dev` and `migrate reset` don't run the seed. Run `npm run seed`.
- **e2e tests don't run `main.ts`:** anything set up there (like Swagger) must be called again in the test (`setupSwagger(app)`).
- `docker compose down -v` **deletes your database**. Plain `down` doesn't.
