# Lesson 40: The MedicationRequest table

**Date:** 2026-12-23
**Roadmap step:** MedicationRequest module (part 1: model + migration)
**Files:** [`prisma/schema.prisma`](../../apps/api/prisma/schema.prisma) · [`migrations/20261223153252_add_medication_request/migration.sql`](../../apps/api/prisma/migrations/20261223153252_add_medication_request/migration.sql)
**Docs:** https://hl7.org/fhir/R4/medicationrequest.html · https://www.prisma.io/docs/orm/prisma-schema/data-model/relations/one-to-many-relations · https://www.postgresql.org/docs/17/indexes-multicolumn.html

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **MedicationRequest** | FHIR's prescription: one medicine for one patient. | (none) |
| **Requester** | FHIR's name for the person who prescribes. | (none) |
| **`authoredOn`** | When the prescription was written. | A `createdAt` that the doctor's record owns |
| **One-to-many** | One row is linked to many rows of another table. | An array property, `medicationRequests: MedicationRequest[]` |

## 2. The idea

| | Encounter | MedicationRequest |
|---|---|---|
| Means | The visit | One medicine prescribed |
| Example | "Seen 10:05, high blood pressure" | "Amlodipine 5 mg, once a day" |
| How many | One per appointment | Any number per visit |

Three medicines in one visit are **three rows**. Each can then be stopped on its own, and each gets its own reminders.

## 3. Code walkthrough

```prisma
encounterId String?    @db.Uuid
encounter   Encounter? @relation(fields: [encounterId], references: [id], onDelete: Restrict)
```

Compare it with Lesson 32:

| | `Encounter.appointmentId` | `MedicationRequest.encounterId` |
|---|---|---|
| `?` | Yes: walk-ins | Yes: a prescription without a recorded visit |
| `@unique` | Yes: one-to-one | **No**: one-to-many |
| Other side | `encounter Encounter?` | `medicationRequests MedicationRequest[]` |

The list on the other side adds no column. The link is stored only in `encounterId`.

### What stays in the JSON

The medicine name and the dose times have no column. We only copy out what we search or sort on: status, date and the two people.

### The indexes

`@@index([patientId, authoredOn])` serves "this patient's prescriptions, newest first": jump to one patient, then read rows already in date order. The plan had `[patientId, status]`, but one patient has few prescriptions, so filtering them by status is cheap.

### What the database does not check

A prescription could name Rahim while its visit was Ayesha's. Both ids exist, so the foreign keys are happy. The service must check it, as it does for encounters (Lesson 34).

## Revision box

> **`@unique` on the foreign key** = one-to-one. **Without it** = one-to-many.
> **One MedicationRequest = one medicine.**
> **Give a field a column only if you search or sort on it.**

## 4. What we verified

In `psql`, inside `BEGIN ... ROLLBACK`:

| Action | Result |
|---|---|
| Two prescriptions for the same visit | Both saved |
| A prescription without a visit | Saved |
| A prescription for a visit that doesn't exist | Refused by `MedicationRequest_encounterId_fkey` |
| Deleting a visit that has prescriptions | Refused (`Restrict`) |

## Gotchas

- Run `npx prisma generate` after a migration, or `prisma.medicationRequest` doesn't exist in TypeScript.
- In tests, delete prescriptions **before** their encounter, patient or doctor (`Restrict`).

## Exercise

1. Open the migration. Why is there no `CREATE UNIQUE INDEX`, when Lesson 32 had one?
2. In `npx prisma studio`, open a visit and find its `medicationRequests`. Is it a real column?
3. On paper: what would go wrong if one row held a list of three medicines and the doctor stopped one?

## Check yourself

1. What makes a relation one-to-one instead of one-to-many?
2. Why does the medicine name have no column?
3. Why is `encounterId` optional?
4. Which mistake can the foreign keys not catch here?
