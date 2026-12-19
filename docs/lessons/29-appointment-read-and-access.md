# Lesson 29: Reading appointments, with access rules

**Date:** 2026-12-19
**Roadmap step:** Appointment module (part 4: read and search)
**Files:** [`appointment-where.ts`](../../apps/api/src/fhir/appointment/appointment-where.ts) · [`appointment-search.ts`](../../apps/api/src/fhir/appointment/appointment-search.ts) · [`appointment.controller.ts`](../../apps/api/src/fhir/appointment/appointment.controller.ts) · [`search-params.ts`](../../apps/api/src/fhir/common/search-params.ts) (`parseReferenceParam`)
**Docs:** https://hl7.org/fhir/R4/search.html#reference · https://docs.nestjs.com/security/authorization · https://cheatsheetseries.owasp.org/cheatsheets/Insecure_Direct_Object_Reference_Prevention_Cheat_Sheet.html

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Row-level access** | Two users call the same route and get different rows. | (none) |
| **Scoping a query** | Adding the access rule to the `WHERE`, so forbidden rows are never loaded. | (none; filtering in the browser is *not* the same) |
| **Reference parameter** | A FHIR search on a link: `patient=<id>` or `patient=Patient/<id>`. | (none) |

## 2. The idea

For Patient (Lesson 22) we could check access **before** the query: is the id in the URL your own id?

That doesn't work here. An appointment id says nothing about whose it is. So the access rule becomes part of the query.

## 3. Code walkthrough

### One function holds the rule

```ts
export function visibleTo(user: AuthUser): Prisma.AppointmentWhereInput {
  if (user.role === 'admin') return {};
  if (user.role === 'patient' && user.patientId) return { patientId: user.patientId };
  if (user.role === 'practitioner' && user.practitionerId) return { practitionerId: user.practitionerId };
  throw new ForbiddenException(...);
}
```

Read and search both use it, so the rule can't differ between them.

**The `&& user.patientId` is important.** In Prisma, `{ patientId: undefined }` means *no filter*: everyone's appointments. So a missing link is refused.

### Read: 404, not 403

```ts
findFirst({ where: { AND: [visibleTo(user), { id }] } })
```

Someone else's appointment and an unknown id both give **404**, with the same message. A 403 would confirm "this appointment exists".

| | Patient (Lesson 22) | Appointment |
|---|---|---|
| Check happens | Before the query | Inside the query |
| Not yours | 403 | 404 |
| Id doesn't exist | 403 | 404 |

The status differs, but the principle is the same: **both cases look identical to the caller.**

### Search: the rule is always ANDed

`?patient=<someone else>` becomes:

```
WHERE patientId = me AND patientId IN (someone else)   → nothing
```

A search parameter can only make the result smaller, never bigger. The `total` uses the same `where`, so the count leaks nothing either.

### Dates

`date=2035-03-05` means a **UTC** day. Our working hours, 09:00–17:00 in Dhaka, are 03:00–11:00 UTC, so they fall on the same date. An appointment before 06:00 in Dhaka would fall on the previous UTC day.

## Gotchas

- **A route that forgets `visibleTo` shows everything.** Every new appointment query must include it, also the cancel flow.
- **`@Roles` doesn't protect rows.** It only says who may call the route.

## Exercise

1. Log in as the seeded patient Rahim, book an appointment, then try to read it as Ayesha.
2. Remove `&& user.patientId` from `visibleTo`. Does TypeScript complain? Which test fails?
3. On paper: how would you write `visibleTo` for Patient, so that doctors see only patients they have appointments with? (It's a later roadmap item.)

## Check yourself

1. Why can't we check access before the query, as we did for Patient?
2. Why 404 and not 403?
3. What does `{ patientId: undefined }` do in Prisma?
4. Why is the access rule ANDed and never ORed with the search?
5. Why must `count` use the same `where`?
