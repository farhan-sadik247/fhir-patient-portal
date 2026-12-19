# Lesson 30: The slots endpoint

**Date:** 2026-12-19
**Roadmap step:** Slots helper endpoint
**Files:** [`slots.ts`](../../apps/api/src/slots/slots.ts) · [`slots.service.ts`](../../apps/api/src/slots/slots.service.ts) · [`slots.controller.ts`](../../apps/api/src/slots/slots.controller.ts) · [`slots.module.ts`](../../apps/api/src/slots/slots.module.ts)
**Docs:** https://docs.nestjs.com/modules#shared-modules · https://hl7.org/fhir/R4/slot.html

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Slot** | A fixed piece of time that can be booked: 09:00–09:20. | (none) |
| **Pure function** | Same input, same output, and it changes nothing else. | A pure pipe in Angular |
| **Feature module import** | Using another module's exported service through `imports`. | Importing an Angular module that exports a service |

## 2. The idea

The booking screen needs to show free times:

```
GET /api/practitioners/:id/slots?date=2035-03-05
→ { "date": "2035-03-05", "timeZone": "Asia/Dhaka", "slots": [{ "start": "...Z", "end": "...Z" }, ...] }
```

We calculate slots on request and don't store them: **all slots of the day − booked ones − past ones.**

It's under `/api`, not `/fhir`, because this isn't a FHIR format. FHIR has its own `Slot` and `Schedule` resources, but we don't support them.

## 3. Code walkthrough

### Calculation apart from the database

| File | Job | How it's tested |
|---|---|---|
| `slots.ts` | Pure functions: `slotsOfDay`, `overlaps`, `freeSlots` | Plain input and output |
| `slots.service.ts` | Loads booked appointments, calls the functions | Fake Prisma |
| `slots.controller.ts` | HTTP: parameters in, JSON out | e2e |

`freeSlots(slots, booked, now)` gets `now` as a **parameter**. If it called `new Date()` itself, the test for past slots would depend on the time of day.

### When do two times overlap?

```ts
a.start < b.end && b.start < a.end
```

This is the answer to exercise 4 of Lesson 26. With `<` and not `<=`, times that only touch don't overlap. The database constraint follows the same rule. If the two disagreed, we'd offer slots that can't be booked.

### Validating one query parameter

```ts
@Query({ schema: slotsQuerySchema }) { date }: { date: string }
```

The same global pipe that checks bodies (Lesson 18) also checks queries. No extra code is needed.

### Using another module's service

`SlotsModule` imports `PractitionerModule`, which exports `PractitionerService`. Its `findById` already throws the 404 for an unknown doctor.

## 4. A free slot is not a promise

Someone else can book the slot while you look at the list. The booking then gets a **409**. So the frontend should handle the 409 by loading the slots again.

The slots endpoint is for convenience. The constraint is the rule.

## Gotchas

- **The date is a day in Dhaka; the slots are in UTC.** 09:00 in Dhaka is `03:00Z`.
- **`+06:00` is fixed in the code.** That's fine for Bangladesh, which has no summer time. It would be wrong for London.
- **Every doctor works 09:00–17:00, every day.** There are no weekends, breaks or days off yet.
- **Booking doesn't require a slot.** `POST /fhir/Appointment` accepts any free time, also at night.

## Exercise

1. In Swagger, get the slots for a doctor, book the first one, and get the slots again.
2. Add a lunch break: no slots between 13:00 and 14:00. Write the test first.
3. On paper: what would you need to store so that each doctor has their own hours?

## Check yourself

1. Why don't we store slots in a table?
2. Why is `now` a parameter of `freeSlots`?
3. Why must `overlaps()` and the database constraint agree?
4. What should the frontend do when booking a free slot returns 409?
5. Why is this route under `/api` and not `/fhir`?
