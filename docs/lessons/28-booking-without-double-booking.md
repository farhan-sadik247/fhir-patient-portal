# Lesson 28: Booking without double booking

**Date:** 2026-12-19
**Roadmap step:** Appointment module (part 3: create with overlap check)
**Files:** [`appointment.service.ts`](../../apps/api/src/fhir/appointment/appointment.service.ts) · [`prevent_double_booking/migration.sql`](../../apps/api/prisma/migrations/20261219133529_prevent_double_booking/migration.sql) · [`prisma-errors.ts`](../../apps/api/src/fhir/common/prisma-errors.ts)
**Docs:** https://www.postgresql.org/docs/17/ddl-constraints.html#DDL-CONSTRAINTS-EXCLUSION · https://www.postgresql.org/docs/17/rangetypes.html · https://www.prisma.io/docs/orm/prisma-migrate/workflows/customizing-migrations · [ADR-014](../DECISIONS.md)

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Constraint** | A rule the database checks on every insert and update. | A validator nobody can skip |
| **Check constraint** | A rule about one row: `end > start`. | (none) |
| **Exclusion constraint** | A rule about two rows: "no two rows may match like this". | (none) |
| **Range type (`tsrange`)** | A start and an end as one value. Postgres can ask if two ranges overlap (`&&`). | (none) |
| **Partial constraint** | A constraint with `WHERE`: it covers only some rows. | (none) |
| **409 Conflict** | The request is valid, but clashes with what is already stored. | (none) |

## 2. The idea

Lesson 26 showed the problem: two requests both ask "is 10:00 free?", both hear "yes", both save.

A transaction around the check doesn't fix it by default, because each one can't see the other's unsaved row. So we skip the question. We just insert, and Postgres refuses the second row.

It's the same pattern as the unique email in Lesson 19: **let the database decide, then translate its error.**

## 3. Code walkthrough

### The rule in SQL

```sql
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_no_double_booking"
  EXCLUDE USING gist (
    "practitionerId" WITH =,
    tsrange("start", "end") WITH &&
  ) WHERE ("status" = 'booked');
```

Read it as: *refuse a row if another row has the **same** practitioner **and** an **overlapping** time. Look only at booked rows.*

- `tsrange` includes the start but not the end. So 10:00–10:20 and 10:20–10:40 don't overlap.
- `WHERE`: a cancelled appointment no longer blocks the slot.
- `btree_gist` is a Postgres extension. This kind of index (GiST) needs it to compare a uuid with `=`.

### A hand-written migration

Prisma's schema language can't describe this rule. So:

```bash
npx prisma migrate dev --create-only --name prevent_double_booking  # empty file
# write the SQL yourself
npx prisma migrate dev                                              # apply it
```

`schema.prisma` has a comment that points to the migration. Otherwise nobody reading the model would know the rule exists.

### The service

`create()` checks in this order:

1. **403** if a patient books for someone else. Nobody learns anything about other patients.
2. **400** if the status isn't `booked`, or the start is in the past.
3. Insert, and translate the database's answer:

| Postgres says | Prisma code | We answer |
|---|---|---|
| Overlap (`23P01`) | `P2039` | **409** |
| Unknown patient or doctor (`23503`) | `P2003` | **400**, naming the reference |
| Anything else | | Thrown again → 500 and logged |

`P2039` only means "some database error", so we look at the Postgres code inside it. We found the real shape by breaking each rule in a small script, not by guessing.

The 409 message never says *who* has the slot. That would leak patient data.

## 4. What we verified

| Check | Result |
|---|---|
| 60 slots, 10 simultaneous bookings each | 60 saved, 540 refused, no double booking |
| Right after another appointment | Allowed |
| Same time, other doctor | Allowed |
| Slot of a cancelled appointment | Can be booked again |
| `prisma migrate diff` after the hand-written SQL | No difference: Prisma won't try to remove it |

## Gotchas

- **Two transactions can, in rare cases, block each other (a deadlock).** Postgres then stops one of them, and that client would get a 500 instead of a 409. The slot is still not double booked. It never happened in our 600 attempts.
- **The rule covers the doctor, not the patient.** A patient can book two doctors at the same time.
- **Length isn't limited.** A patient could book a doctor for a whole day. See the open questions in [HANDOFF.md](../../HANDOFF.md).

## Exercise

1. Book a slot in Swagger, then book it again. Read the 409.
2. In `psql`, run `\d "Appointment"` and find both constraints.
3. On paper: change the constraint so that one **patient** can't have two overlapping appointments either.

## Check yourself

1. Why isn't "check, then insert" safe, even inside a transaction?
2. What do `=` and `&&` compare in the constraint?
3. Why is there a `WHERE ("status" = 'booked')`?
4. Why is an unknown doctor a 400 and a busy doctor a 409?
5. Why does the service throw unknown errors again?
