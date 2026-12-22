# Lesson 35: Finishing a visit in one transaction

**Date:** 2026-12-22
**Roadmap step:** Encounter module (part 4: update + `fulfilled`)
**Files:** [`encounter.service.ts`](../../apps/api/src/fhir/encounter/encounter.service.ts) · [`appointment.service.ts`](../../apps/api/src/fhir/appointment/appointment.service.ts) (`fulfil`) · [`encounter.module.ts`](../../apps/api/src/fhir/encounter/encounter.module.ts)
**Docs:** https://docs.nestjs.com/modules#shared-modules · https://www.prisma.io/docs/orm/prisma-client/queries/transactions#interactive-transactions

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Transaction** | Several writes that all happen or none do. | (none) |
| **Commit / rollback** | Keep all the writes / undo all of them. | (none) |
| **Interactive transaction** | Prisma runs your function with a special client, `tx`. If the function throws, it rolls back. | (none) |
| **Shared module** | A module that `exports` a provider, so modules importing it can inject it. | `exports` in an `NgModule` |

## 2. The idea

Finishing a visit changes two rows:

```
Encounter    in-progress → finished
Appointment  booked      → fulfilled
```

If the server crashed between them, we'd have a finished visit with an appointment that still says `booked`. A transaction makes that impossible.

## 3. Code walkthrough

### The transaction

```ts
const row = await this.prisma.$transaction(async (tx) => {
  const updated = await tx.encounter.update({ ... });
  await this.fulfilIfFinished(data, tx);
  return updated;
});
```

- Every query inside uses `tx`. A query on `this.prisma` would run **outside** the transaction and not be undone.
- `fulfil()` throws a 409 for a `cancelled` or `noshow` appointment. The throw causes the rollback, so the encounter write is undone too.

`POST` does the same, because a visit can be recorded after it's already over.

### One service uses another

The rules about appointments stay in `AppointmentService`. Encounter only calls `fulfil()`:

```ts
@Module({ providers: [AppointmentService], exports: [AppointmentService] })
export class AppointmentModule {}

@Module({ imports: [AppointmentModule], ... })
export class EncounterModule {}
```

Providers are private to their module until exported. Forget either line and Nest stops at startup with "can't resolve dependencies".

### `updateMany` for one row

`update` throws P2025 when no row matches; `updateMany` returns `{ count: 0 }`. The encounter update already uses P2025 to mean "the *encounter* changed", so the count keeps the two cases apart.

### Rules for a finished visit

| Change | Result |
|---|---|
| Correct the notes or times | Allowed |
| Reopen it | 400 |
| Remove or swap its appointment | 400 |
| Add a forgotten appointment | Allowed, and it becomes `fulfilled` |

Without these, an appointment could be `fulfilled` with no finished visit behind it.

## Revision box

> **All or nothing** → `$transaction(async (tx) => ...)`, and use `tx` everywhere inside.
> **Throw = rollback.**
> **Use another module's service** → it `exports`, you `imports`.

## 4. How the rollback was tested

The e2e test starts a visit, marks its appointment `cancelled`, then tries to finish the visit. The answer is 409, and the encounter is read again: still `in-progress`, still version 1.

## Gotchas

- Keep transactions short: they hold a database connection. No emails or HTTP calls inside.
- A doctor can still change a `fulfilled` appointment by hand with `PUT /fhir/Appointment/:id`. Nothing checks the encounter then.

## Exercise

1. In `create`, change `tx.encounter.create` to `this.prisma.encounter.create`. Which e2e test fails, and what is left in the database?
2. Remove `exports` from `AppointmentModule` and start the API. Read the error.
3. In Swagger, book as Rahim, record the visit as the doctor, finish it, and read the appointment as Rahim.

## Check yourself

1. What does a transaction guarantee?
2. What makes Prisma roll back?
3. Why must `fulfil()` receive `tx`?
4. Why does `fulfil()` live in `AppointmentService`?
5. Why can't a finished visit be reopened?
