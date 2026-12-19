# Lesson 26: The Appointment table

**Date:** 2026-12-19
**Roadmap step:** Appointment module (part 1: model + migration)
**Files:** [`prisma/schema.prisma`](../../apps/api/prisma/schema.prisma) · [`migrations/20261219132839_add_appointment/migration.sql`](../../apps/api/prisma/migrations/20261219132839_add_appointment/migration.sql) · [`test/patient.e2e-spec.ts`](../../apps/api/test/patient.e2e-spec.ts)
**Docs:** https://www.prisma.io/docs/orm/prisma-schema/data-model/relations/one-to-many-relations · https://www.postgresql.org/docs/17/indexes-multicolumn.html · https://hl7.org/fhir/R4/appointment.html

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **One-to-many** | One row here is linked to many rows there: one patient, many appointments. | A parent object with an array of children |
| **Foreign key** | A column holding another table's id. Postgres checks that the id really exists. | (none; a TypeScript type can't check this) |
| **Composite index** | One index over two or more columns, in a fixed order. | (none) |
| **Participant** | FHIR's word for anyone taking part in an appointment: patient, doctor, room. | (none) |
| **Race condition** | Two things run at the same time, and the result depends on who is faster. | Two `fetch` calls where the slower, older answer wins |

## 2. The idea

`Appointment` is our first table that links two FHIR resources:

```
Patient 1 ──── many Appointment many ──── 1 Practitioner
```

The link is stored on the "many" side. Each appointment row has one `patientId` and one `practitionerId`. The patient row stores nothing about its appointments.

Compare with Lesson 19:

| | `User.patientId` | `Appointment.patientId` |
|---|---|---|
| Relation | One-to-one | One-to-many |
| `@unique`? | Yes: one account per patient | **No**: a patient can have many appointments |
| Required? | No (admins have none) | Yes |

## 3. Code walkthrough

```prisma
model Appointment {
  // id, versionId, lastUpdated, resource: same as Patient

  status String
  start  DateTime
  end    DateTime

  patientId      String       @db.Uuid
  patient        Patient      @relation(fields: [patientId], references: [id], onDelete: Restrict)
  practitionerId String       @db.Uuid
  practitioner   Practitioner @relation(fields: [practitionerId], references: [id], onDelete: Restrict)

  @@index([practitionerId, start])
  @@index([patientId, start])
}
```

### Two lines per link, one column

`patientId` is the real column. `patient` is only for Prisma, so you can write `include: { patient: true }`. The same goes for `appointments Appointment[]` on `Patient`: the migration adds no column to the `Patient` table. Check the SQL: there is no `ALTER TABLE "Patient"`.

### From the FHIR list to two columns

FHIR keeps both people in one list:

```json
"participant": [
  { "actor": { "reference": "Patient/uuid" }, "status": "accepted" },
  { "actor": { "reference": "Practitioner/uuid" }, "status": "accepted" }
]
```

Inside JSON, `"Patient/uuid"` is just text. Nothing stops it from pointing to a patient who doesn't exist. As a foreign key, Postgres checks it. The mapper (Lesson 27) will copy the ids out with `parseReference()`.

### `onDelete: Restrict`

A patient or doctor with appointments can't be deleted. We don't delete clinical data (ADR-007), and the database now enforces it.

### `status` is text, not an enum

`Role` is our own list, so it's a Postgres enum. `status` comes from FHIR, and we allow only some of its codes. The Zod schema will check them in Lesson 27, the same way it checks `Patient.gender`. Adding a code later then needs no migration.

## 4. Why the index order matters

Think of a phone book sorted by **surname, then first name**:

- Find "Hossain, Rahim": fast.
- Find every "Hossain": fast.
- Find everyone called "Rahim": slow, they're spread over the whole book.

`@@index([practitionerId, start])` is sorted the same way: by doctor, then by time.

| Query | Uses this index well? |
|---|---|
| Dr. X's appointments on Monday | Yes: jump to Dr. X, read Monday |
| All of Dr. X's appointments | Yes |
| Everyone's appointments on Monday | No: Monday is spread over all doctors |

Rule of thumb: **columns compared with `=` first, ranges last.**

We add two indexes because we ask two questions: "this doctor's appointments" and "this patient's appointments". Postgres does **not** index foreign keys by itself.

## 5. What this table does not do yet

It accepts two `booked` appointments for the same doctor at the same time. We tested it, and Postgres saved both.

Checking in the service first isn't enough:

```
Request A: is 10:00 free? → yes
Request B: is 10:00 free? → yes
Request A: save
Request B: save          ← double booking
```

This is a race condition. You've seen the answer before: for emails we let the unique index decide (Lesson 19). But `@unique` only compares equal values, and 10:00–10:20 and 10:10–10:30 are not equal, they *overlap*. Postgres has an **exclusion constraint** for exactly this. That's the plan for Lesson 28.

## 6. What we verified

Tested in `psql` inside `BEGIN ... ROLLBACK`, so no test rows were left behind.

| Check | Result |
|---|---|
| Appointment for an unknown patient | Refused by `Appointment_patientId_fkey` |
| Delete a patient who has appointments | Refused by the same foreign key |
| One doctor, one day, 6000 rows | `EXPLAIN` shows `Appointment_practitionerId_start_idx` in use |
| Two overlapping appointments | **Both saved** (fixed in Lesson 28) |

## 7. Bonus: a flaky test

A **flaky** test passes or fails without any code change. One e2e test did this:

```ts
const before = await prisma.patient.count();
// ... send a bad patient, expect 400 ...
expect(await prisma.patient.count()).toBe(before); // expected 17 to be 16
```

Vitest runs test files **in parallel**, and they share one database. Another file added a patient between the two counts. It's a race condition again.

The fix is to ask only about this test's own data:

```ts
expect(await prisma.patient.count({ where: { gender: 'banana' } })).toBe(0);
```

> **Revision: tests that share a database** should never depend on the total number of rows. Look for your own rows only.

## Gotchas

- **Run `npx prisma generate` after `migrate dev`**, or TypeScript doesn't know `prisma.appointment`.
- **`end` is a reserved word in SQL.** Prisma quotes it for you. In `psql`, write `"end"`.
- **Delete appointments before their patient or doctor** in test cleanup, because of `Restrict`.
- **Times are stored in UTC.** 10:00 in Dhaka is `04:00Z`.

## Exercise

1. **Read the SQL.** Open the migration and find the line that each part of the model created. Which model lines created nothing?
2. **Break a rule.** Run `npx prisma studio`, open `Appointment` and add a row with a made-up `patientId`. Read the error.
3. **Index on paper.** Which of these can use `[patientId, start]` well: (a) Rahim's next appointment, (b) all appointments tomorrow, (c) all of Rahim's appointments?
4. **Overlap on paper.** A runs from `startA` to `endA`, B from `startB` to `endB`. Write the condition for "A and B overlap". Should 10:00–10:20 and 10:20–10:40 count as overlapping?

## Check yourself

1. In a one-to-many relation, which table holds the foreign key?
2. Why does `User.patientId` have `@unique` but `Appointment.patientId` doesn't?
3. What does `appointments Appointment[]` add to the database?
4. Why copy the two ids out of `participant` if they're already in the JSON?
5. Why is the index `[practitionerId, start]` and not `[start, practitionerId]`?
6. Why can't "check first, then save" stop double bookings?
7. Why can't `@unique` stop them either?
8. What made the e2e test flaky, and what's the general rule?
