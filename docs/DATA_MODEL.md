# Data Model

## Storage approach

Each FHIR resource type gets **its own table**. Each table has:
- a `resource` **JSONB** column holding the full FHIR JSON (the source of truth for responses), and
- a few **normal indexed columns** copied out of the JSON for searching and access checks (patient id, dates, status).

The mapper keeps the two in sync: on every create/update, it writes the JSON and refreshes the search columns.

Why this approach: see `DECISIONS.md` (ADR-002).

## Prisma schema (starting point)

> **The real schema is [`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma).** This page is the plan; models move into the real file one phase at a time. The real file uses **Prisma 7** `generator`/`datasource` blocks (`prisma-client` generator, URL in `prisma.config.ts`), not the Prisma 6 style that tutorials show (see ADR-011).
>
> **Done so far:** `Patient` (migration `20261216074615_add_patient`, Lesson 11), `Role` + `User` (migration `20261217144210_add_user`, Lesson 19), `Practitioner` + `User.practitionerId` (migration `20261218125557_add_practitioner`, Lesson 23), `Appointment` (migration `20261219132839_add_appointment`, Lesson 26; overlap rule in `20261219133529_prevent_double_booking`, Lesson 28). Other relations (Encounter, ...) are added when those models arrive.
>
> Changes from this plan in the real file: ids are `@db.Uuid`; `Role` values are **lowercase** (`patient`, `practitioner`, `admin`) to match the role names in CLAUDE.md, the API spec and future JWT claims; `User` and `Appointment` relations use `onDelete: Restrict`.

```prisma

enum Role {
  patient
  practitioner
  admin
}

model User {
  id             String   @id @default(uuid())
  email          String   @unique
  passwordHash   String
  role           Role
  patientId      String?  @unique
  practitionerId String?  @unique
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  patient      Patient?      @relation(fields: [patientId], references: [id])
  practitioner Practitioner? @relation(fields: [practitionerId], references: [id])
}

model Patient {
  id          String   @id @default(uuid()) @db.Uuid   // real Postgres uuid column
  versionId   Int      @default(1)
  lastUpdated DateTime @updatedAt
  resource    Json                                     // jsonb; no id/meta inside (they come from the columns)
  // search columns
  family      String?    // ALL family names, space-separated
  given       String?    // ALL given names, space-separated ("Rahim Uddin")
  birthDate   DateTime? @db.Date
  gender      String?
  active      Boolean  @default(true)

  user         User?
  appointments Appointment[]
  encounters   Encounter[]
  medicationRequests MedicationRequest[]
  observations Observation[]

  @@index([birthDate])
  // No btree index on family/given: "contains" search (ILIKE '%x%') can't use it.
  // Later improvement if needed: a pg_trgm (trigram) GIN index.
}

model Practitioner {
  id          String   @id @default(uuid())
  versionId   Int      @default(1)
  lastUpdated DateTime @updatedAt
  resource    Json
  family      String?
  given       String?
  active      Boolean  @default(true)

  user         User?
  appointments Appointment[]
  encounters   Encounter[]
  medicationRequests MedicationRequest[]
  observations Observation[]
}

model Appointment {
  id             String   @id @default(uuid())
  versionId      Int      @default(1)
  lastUpdated    DateTime @updatedAt
  resource       Json
  status         String
  start          DateTime
  end            DateTime
  patientId      String
  practitionerId String

  patient      Patient      @relation(fields: [patientId], references: [id])
  practitioner Practitioner @relation(fields: [practitionerId], references: [id])
  encounters   Encounter[]

  @@index([practitionerId, start])
  @@index([patientId, start])
}

model Encounter {
  id          String   @id @default(uuid()) @db.Uuid
  versionId   Int      @default(1)
  lastUpdated DateTime @updatedAt
  resource    Json

  // Search columns (copied out of `resource`)
  status      String // planned | in-progress | finished | cancelled
  periodStart DateTime? // UTC; empty while the visit hasn't started

  patientId      String       @db.Uuid
  patient        Patient      @relation(fields: [patientId], references: [id], onDelete: Restrict)
  practitionerId String       @db.Uuid
  practitioner   Practitioner @relation(fields: [practitionerId], references: [id], onDelete: Restrict)

  // Optional: a walk-in has no appointment. @unique = at most one visit per
  // appointment. Postgres allows any number of empty (NULL) values.
  appointmentId String?      @unique @db.Uuid
  appointment   Appointment? @relation(fields: [appointmentId], references: [id], onDelete: Restrict)

  medicationRequests MedicationRequest[]
  observations       Observation[]

  @@index([practitionerId, periodStart])
  @@index([patientId, periodStart])
}

model MedicationRequest {
  id          String   @id @default(uuid()) @db.Uuid
  versionId   Int      @default(1)
  lastUpdated DateTime @updatedAt
  resource    Json

  // Search columns (copied out of `resource`). The medicine and its dose times
  // stay in the JSON: nobody searches on them.
  status     String // active | completed | stopped | cancelled
  authoredOn DateTime // when it was written, UTC

  patientId   String       @db.Uuid
  patient     Patient      @relation(fields: [patientId], references: [id], onDelete: Restrict)
  // FHIR's name for the doctor who prescribes.
  requesterId String       @db.Uuid
  requester   Practitioner @relation(fields: [requesterId], references: [id], onDelete: Restrict)

  // Optional: the visit it was written in. Not @unique, unlike
  // Encounter.appointmentId: one visit can have several prescriptions.
  encounterId String?    @db.Uuid
  encounter   Encounter? @relation(fields: [encounterId], references: [id], onDelete: Restrict)

  doses DoseReminder[]

  // "This person's prescriptions, newest first."
  @@index([patientId, authoredOn])
  @@index([requesterId, authoredOn])
}

model Observation {
  id          String   @id @default(uuid()) @db.Uuid
  versionId   Int      @default(1)
  lastUpdated DateTime @updatedAt
  resource    Json

  // Search columns (copied out of `resource`). The measured value stays in the
  // JSON: we show and chart it, but never search on it.
  status        String // preliminary | final | cancelled
  category      String // laboratory | vital-signs
  code          String? // LOINC code; empty for a test that has none
  effectiveDate DateTime // when it was measured (not when it was typed in), UTC

  patientId   String        @db.Uuid
  patient     Patient       @relation(fields: [patientId], references: [id], onDelete: Restrict)
  // The practitioner who recorded it. Optional: a result can also come from a
  // lab report that the patient uploads (Phase 5).
  performerId String?       @db.Uuid
  performer   Practitioner? @relation(fields: [performerId], references: [id], onDelete: Restrict)
  // Optional: the visit it was measured in. One visit can have many results.
  encounterId String?       @db.Uuid
  encounter   Encounter?    @relation(fields: [encounterId], references: [id], onDelete: Restrict)

  uploadJobId String?    @db.Uuid // the lab report it was read from
  uploadJob   UploadJob? @relation(fields: [uploadJobId], references: [id], onDelete: Restrict)

  // For a chart: "this patient's fasting sugar over time". Fixed values first
  // (patient, code), the one we sort by last.
  @@index([patientId, code, effectiveDate])
  @@index([uploadJobId])
}

// ---------- Non-FHIR support tables ----------

model DoseReminder {
  id     String    @id @default(uuid()) @db.Uuid
  dueAt  DateTime // UTC
  sentAt DateTime? // empty = not sent yet

  // Cascade: a reminder means nothing without its prescription.
  medicationRequestId String            @db.Uuid
  medicationRequest   MedicationRequest @relation(fields: [medicationRequestId], references: [id], onDelete: Cascade)

  @@unique([medicationRequestId, dueAt])
  @@index([sentAt, dueAt])
}

// Only reminders that were sent; the coming ones follow from Appointment.start.
model AppointmentReminder {
  dueAt  DateTime // UTC: the start minus 24 hours or 1 hour
  sentAt DateTime

  appointmentId String      @db.Uuid
  appointment   Appointment @relation(fields: [appointmentId], references: [id], onDelete: Cascade)

  @@id([appointmentId, dueAt])
}

enum UploadStatus {
  pending // waits in the queue
  processing // being read (or waiting for the next attempt)
  needs_review // results are saved, the patient must check them
  confirmed // checked by the patient
  failed // see `error`
}

// One uploaded lab report. The file itself is not in the database.
model UploadJob {
  id         String       @id @default(uuid()) @db.Uuid
  status     UploadStatus @default(pending)
  fileName   String // made by us: "<id>.pdf"
  sampleDate DateTime     @db.Date // as the patient entered it
  error      String? // for the patient to read
  unmatched  String[] // lines that could not be read
  createdAt  DateTime     @default(now())
  updatedAt  DateTime     @updatedAt

  patientId String  @db.Uuid
  patient   Patient @relation(fields: [patientId], references: [id], onDelete: Restrict)

  observations Observation[]
}
```

## Notes

- **Versioning:** increment `versionId` in the service on every update and write it into `resource.meta.versionId`. Full history (`_history`) is out of scope.
- **Search on `name`:** query `family` and `given` columns with `contains` + `mode: 'insensitive'`.
- **Dates:** store UTC. The frontend shows Asia/Dhaka time.
- **Rules that exist only in SQL:** `Appointment_end_after_start` (check) and `Appointment_no_double_booking` (exclusion constraint, ADR-014). Prisma's schema language can't describe them, so they are in a hand-written migration.
- **Seed data:** `prisma/seed.ts` (`npm run seed`) creates 1 admin, 3 practitioners and 10 patients. Planned for Phases 3 and 4: appointments across the next 2 weeks, and some past encounters with prescriptions and lab results. Use fake names only.
- **Later option:** a single generic `Resource` table (type + JSONB) is how real FHIR servers often work. Revisit this after the MVP as a learning exercise.
