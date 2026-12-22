# Lesson 32: The Encounter table

**Date:** 2026-12-22
**Roadmap step:** Encounter module (part 1: model + migration)
**Files:** [`prisma/schema.prisma`](../../apps/api/prisma/schema.prisma) · [`migrations/20261222084511_add_encounter/migration.sql`](../../apps/api/prisma/migrations/20261222084511_add_encounter/migration.sql)
**Docs:** https://hl7.org/fhir/R4/encounter.html · https://www.prisma.io/docs/orm/prisma-schema/data-model/relations/one-to-one-relations · https://www.postgresql.org/docs/17/ddl-constraints.html#DDL-CONSTRAINTS-UNIQUE-CONSTRAINTS

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Encounter** | FHIR's record of a visit that actually happened. | (none) |
| **Walk-in** | A visit with no appointment. | (none) |
| **Optional relation** | A foreign key that may be empty. | An optional property, `appointment?: Appointment` |
| **NULL** | SQL's "no value". `NULL` never equals another `NULL`. | `null`, but `null === null` is true in JavaScript |

## 2. The idea

| | Appointment | Encounter |
|---|---|---|
| Means | The plan | What happened |
| Example | "Tuesday 10:00" | "Seen 10:05–10:23, high blood pressure" |
| No-show | Exists | Does not exist |

Our rule: an encounter **may** have an appointment, and an appointment has **at most one** encounter.

## 3. Code walkthrough

```prisma
appointmentId String?      @unique @db.Uuid
appointment   Appointment? @relation(fields: [appointmentId], references: [id], onDelete: Restrict)
```

- `?` makes it optional: walk-ins.
- `@unique` makes it one-to-one: no second visit record for the same appointment.

Both work together because of how Postgres treats NULL. A unique index says "no two equal values", and two NULLs are not equal. So any number of walk-ins is fine.

On the other side:

```prisma
model Appointment {
  encounter Encounter?   // one, not a list, because the key is unique
}
```

It adds no column. `Patient` and `Practitioner` get `encounters Encounter[]`, which adds none either.

### `periodStart` is optional

A `planned` encounter hasn't started yet, so it has no start time.

### What the database does not check

An encounter could name Rahim while its appointment is Ayesha's. Both ids exist, so every foreign key is happy. The service will check this in Lesson 34.

## Revision box

> **One-to-one** = a foreign key with `@unique`.
> **Optional** = `?`, and NULLs don't collide.
> **Foreign keys prove a row exists**, not that two rows agree.

## 4. What we verified

In `psql`, inside `BEGIN ... ROLLBACK`:

| Insert | Result |
|---|---|
| Two encounters without an appointment | Both saved |
| First encounter for an appointment | Saved |
| Second encounter for the same appointment | Refused by `Encounter_appointmentId_key` |

## Gotchas

- Run `npx prisma generate` after a migration, or `prisma.encounter` doesn't exist in TypeScript.
- In tests, delete encounters **before** their appointment, patient or doctor (`Restrict`).

## Exercise

1. Open the migration. Which line enforces "at most one"? Which model lines created no SQL?
2. In `npx prisma studio`, add two encounters for one appointment and read the error. Delete your row afterwards.
3. On paper: what would change if one appointment could have several encounters?

## Check yourself

1. What is the difference between an Appointment and an Encounter?
2. Why can many walk-ins exist when `appointmentId` is unique?
3. Why is it `encounter Encounter?` and not `Encounter[]`?
4. What can a foreign key not check?
