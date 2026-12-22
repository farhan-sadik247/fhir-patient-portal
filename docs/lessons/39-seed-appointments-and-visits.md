# Lesson 39: Appointments and visits in the seed

**Date:** 2026-12-22
**Roadmap step:** Add appointments to the seed script (last step of Phase 3)
**Files:** [`prisma/seed.ts`](../../apps/api/prisma/seed.ts) · [`prisma/seed/seed-visits.ts`](../../apps/api/prisma/seed/seed-visits.ts) · [`prisma/seed/seed-visits.spec.ts`](../../apps/api/prisma/seed/seed-visits.spec.ts)
**Docs:** https://www.prisma.io/docs/orm/prisma-migrate/workflows/seeding · https://www.prisma.io/docs/orm/prisma-client/queries/transactions#interactive-transactions

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Relative date** | "2 days from today" instead of a fixed date. | (none) |
| **Injecting the clock** | Passing `now` in as a parameter, so a test can choose the time. | Passing a fake date to a pure function |
| **Data-driven code** | A plain list describes *what*, one loop does *how*. | A route config array, or `items.map(...)` |

## 2. The idea

Since Lesson 37 a doctor sees only their own patients. With no appointments in the seed, every doctor saw an empty list. Now `npm run seed` also creates:

| Kind | How many |
|---|---|
| Fulfilled appointment + finished visit | 3 |
| No-show | 1 |
| Cancelled | 1 |
| Walk-in (visit only) | 1 |
| Upcoming | 4 |

## 3. Code walkthrough

### A list, then a loop

```ts
{ doctor: NUSRAT, patient: RAHIM, day: 2, slot: 3, kind: 'booked', reason: '...' }
```

`day` counts from today, so there are always past and coming appointments, whenever you seed. `slot: 3` is the fourth slot of `slotsOfDay()`, 10:00. Using that list means the seed can't create a time the API would refuse.

### `now` is a parameter

`timeOf(visit, now)` never calls `new Date()` itself. The test passes 20:00 UTC, when it's already tomorrow in Dhaka, and checks that nothing slips by a day.

### Past appointments skip the API's rule

`POST` refuses a start in the past. The seed writes to the database directly, so it can create history. That is why the tests check the data with the same Zod schemas.

### All or nothing

Everything is in one `$transaction`. If the script stopped halfway without it, the next run would find "some exist", skip, and never add the rest.

### Safe to run twice

If the seeded doctors have **any** appointment or visit, this part is skipped. It never adds to or changes what you made by hand.

## Revision box

> **"Skip if any exist" needs a transaction**, or a half-finished run blocks itself forever.
> **Pass `now` in** → the time can be tested.

## Gotchas

- **The dates don't move.** Seed today, and in a week the "upcoming" ones are in the past. For fresh dates, delete the encounters first, then the appointments (e.g. in `npx prisma studio`), and seed again. This also removes the ones you made yourself.
- Arif, Joya, Imran and Sadia have no visits on purpose: no doctor can see them.

## Exercise

1. Log in as `dr.nusrat.karim@portal.test` and search patients. Which three do you get? Now as `dr.tanvir.ahmed@portal.test`: why is Rahim missing?
2. Add an upcoming appointment for Arif. Which tests check it for you?
3. Give a `booked` one `day: -1`. Which test fails?

## Check yourself

1. Why are the dates relative?
2. Why is `now` a parameter?
3. What could go wrong without the transaction?
4. Why can the seed create past appointments when the API can't?
