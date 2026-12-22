# Lesson 31: Cancelling (updating) an appointment

**Date:** 2026-12-22
**Roadmap step:** Patient cancel flow
**Files:** [`appointment.service.ts`](../../apps/api/src/fhir/appointment/appointment.service.ts) · [`appointment.controller.ts`](../../apps/api/src/fhir/appointment/appointment.controller.ts) · [`appointment.e2e-spec.ts`](../../apps/api/test/appointment.e2e-spec.ts)
**Docs:** https://hl7.org/fhir/R4/http.html#update · https://docs.nestjs.com/controllers#request-payloads · https://www.prisma.io/docs/orm/prisma-client/queries/transactions#optimistic-concurrency-control

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **State transition rule** | Which status may change into which, and who may do it. | Disabling a button by status, but enforced on the server |
| **Lost update** | Two people read the same row, both save, and the second silently erases the first. | Two browser tabs saving the same form |
| **Optimistic locking** | Save only if the version is still the one you read; otherwise fail. Nothing is locked while you think. | An `If-Match` / ETag check |
| **Deep equality** | Comparing two objects value by value, not by reference. | `isEqual` from lodash |

## 2. The idea

`PUT` replaces the **whole** resource. A patient who is allowed to cancel could send `status: "cancelled"` together with a new `start`. So it isn't enough to look at the new status: the service compares the new resource with the stored one.

| Role | Which appointments | Allowed change |
|---|---|---|
| patient | own | `booked` → `cancelled`, before it starts |
| practitioner | own | status only |
| admin | any | anything valid |

A patient can't cancel once it has started: by then it happened or was a no-show, and the clinic records which.

## 3. Code walkthrough

### Read, check, save

```ts
const current = findFirst({ where: { AND: [visibleTo(user), { id }] } }); // 404
assertMayChange(current, data, user);                                     // 403 / 400
update({ where: { id, versionId: current.versionId }, ... });             // 409
```

Booking needed no read first, because the database could decide alone. Here the answer depends on the stored status, so we must read.

### "Only the status changed"

```ts
isDeepStrictEqual(withoutStatus(current), withoutStatus(data))
```

`isDeepStrictEqual` comes from Node (`node:util`). It ignores key order, which matters because Postgres JSONB reorders keys. `id` and `meta` aren't compared: `toAppointmentData` drops them.

It compares the stored JSON as text values. `10:00+06:00` and `04:00Z` are the same moment but different strings, so a patient must send back what they read.

### The version check

```
10:00:00  patient reads   (version 1, booked)
10:00:01  doctor reads    (version 1, booked)
10:00:02  doctor saves    fulfilled  → version 2
10:00:03  patient saves   where versionId = 1 → no row → 409
```

Without `versionId` in the `where`, the patient would overwrite "fulfilled" with "cancelled". Prisma reports "no row" as error P2025.

### Which error when

| Situation | Status |
|---|---|
| Not your appointment, or unknown id | 404 |
| Body `id` differs from the URL | 400 |
| Your role may not make this change | 403 |
| Already cancelled, or already started | 400 |
| Practitioner is busy, or someone saved first | 409 |

### Cancelling frees the slot

No code needed. The exclusion constraint (Lesson 28) and the slots endpoint only count `booked` rows.

## Revision box

> **PUT = full replace** → check what changed, not only what was asked for.
> **Read then write** → put the version in the `where`.
> **Hiding a button is not security** → the rule lives in the service.

## Gotchas

- Cancelling twice gives 400 the second time: only a `booked` appointment can be cancelled.
- A practitioner can set any of our five statuses, including back to `booked`. If the time has been taken since, that is a 409.

## Exercise

1. Start the API, log in as Rahim in Swagger, book, then cancel with `PUT`. Read it again: what is `meta.versionId`?
2. Try to cancel and move the time in the same request. Which status do you get?
3. Remove `versionId: current.versionId` from the `where`. Which test fails, and why does no e2e test fail?
4. On paper: should a patient have to cancel at least 24 hours ahead? Which line would change?

## Check yourself

1. Why is checking `status === 'cancelled'` not enough?
2. What is a lost update, and how does `versionId` stop it?
3. Why is it called *optimistic* locking?
4. Why 404 for someone else's appointment but 403 for a forbidden change to your own?
5. Why did booking need no read first, but updating does?
