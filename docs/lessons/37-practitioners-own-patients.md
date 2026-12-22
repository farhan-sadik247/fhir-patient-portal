# Lesson 37: Practitioners see only their own patients

**Date:** 2026-12-22
**Roadmap step:** Practitioners read and search only their own patients
**Files:** [`patient-where.ts`](../../apps/api/src/fhir/patient/patient-where.ts) (`patientsVisibleTo`) · [`patient.service.ts`](../../apps/api/src/fhir/patient/patient.service.ts) · [`patient-access.e2e-spec.ts`](../../apps/api/test/patient-access.e2e-spec.ts)
**Docs:** https://www.prisma.io/docs/orm/prisma-client/queries/relation-queries#relation-filters · https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Relation filter** | Filtering rows by what is in a *linked* table. | `patients.filter(p => p.appointments.some(...))`, but done by the database |
| **`some`** | At least one linked row matches. | `Array.prototype.some` |
| **`EXISTS`** | The SQL behind `some`: "is there any such row?" | (none) |
| **Least privilege** | Give each user only the access their work needs. | (none) |

## 2. The idea

Until now a doctor could read **every** patient. The rule is now: a patient is yours if you have

- an appointment with them that isn't `cancelled`, **or**
- any recorded visit with them (this covers walk-ins).

An Appointment row has a `practitionerId`, so `visibleTo` was a simple filter. A Patient row doesn't: the link is in two other tables.

## 3. Code walkthrough

### The rule

```ts
OR: [
  { appointments: { some: { practitionerId, status: { not: 'cancelled' } } } },
  { encounters: { some: { practitionerId } } },
]
```

`appointments` and `encounters` are the back-side fields from Lessons 26 and 32. They created no column, but they make this filter possible.

Both conditions of the appointment are inside **one** `some`: the *same* appointment must be with this doctor and not cancelled.

### Read and search

```ts
findFirst({ where: { AND: [patientsVisibleTo(user), { id }] } })
const where = { AND: [patientsVisibleTo(user), buildPatientWhere(search)] };
```

`findUnique` became `findFirst`, because the filter is more than a unique key now.

### Status codes

| Who | Someone else's patient |
|---|---|
| Patient | 403, decided before any query (Lesson 22) |
| Practitioner | 404, the same as an unknown id |

A practitioner's 403 would confirm that the patient exists.

## Revision box

> **Filter by a linked table** → `some`.
> **Conditions about the same row** → inside the same `some`.
> **`count` leaks too** → it uses the same `where`.

## Gotchas

- **A doctor can't find a new walk-in patient by name.** An admin gives them the id.
- **Recording a walk-in gives access.** Whoever knows a patient's id can record a visit and then read the record. The encounter shows who did it.
- **After a cancellation** the doctor still sees the cancelled appointment, but the patient behind it gives 404.
- **The seeded doctors see no patients** until someone books: the seed has no appointments yet.

## Exercise

1. In Swagger, search patients as a seeded doctor (empty), book as Rahim with that doctor, and search again.
2. Split the appointment filter into two `some` blocks, one per condition. Which patient would then wrongly show up?
3. On paper: how would you make access end one year after the last visit?

## Check yourself

1. Why can't Patient use the `visibleTo` from Appointment?
2. What does `some` become in SQL?
3. Why 404 for a doctor but 403 for a patient?
4. Why would a wrong `total` be a leak?
