# Lesson 36: Searching encounters

**Date:** 2026-12-22
**Roadmap step:** Encounter module (part 5: search)
**Files:** [`encounter-search.ts`](../../apps/api/src/fhir/encounter/encounter-search.ts) · [`encounter-where.ts`](../../apps/api/src/fhir/encounter/encounter-where.ts) · [`encounter.controller.ts`](../../apps/api/src/fhir/encounter/encounter.controller.ts)
**Docs:** https://hl7.org/fhir/R4/search.html · https://www.prisma.io/docs/orm/prisma-client/queries/filtering-and-sorting · https://www.postgresql.org/docs/17/queries-order.html

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **`nulls: 'first'`** | Where rows with an empty sort column go. | A custom compare function in `sort()` |
| **Three-valued logic** | In SQL a comparison is true, false or *unknown*. Anything compared with NULL is unknown. | (none; in JavaScript `null >= 5` is simply false) |

## 2. The idea

Same path as Appointment (Lesson 29):

```
query string → parseEncounterSearch → buildEncounterWhere → service → Bundle
   (text)        (typed, or 400)        (+ access rule)      (rows)
```

What's new is a sort column that can be **empty**: a planned visit has no `periodStart`.

## 3. Code walkthrough

### Order

```ts
[{ periodStart: { sort: 'desc', nulls: 'first' } }, { id: 'asc' }]
```

- Appointments list the **earliest** first, like an agenda. Encounters list the **newest** first, like a medical history.
- Visits without a start come first. We write `nulls` out so nobody has to remember the database's default.
- `id` breaks ties. Without it, two visits with the same start could swap places between page 1 and page 2.

### Date filter and empty starts

`date=ge2035-03-05` becomes `periodStart >= ...`. For a planned visit that is `NULL >= ...`, which is unknown, so the row is left out. A planned visit never matches a `date`.

### Copy or share?

`encounter-search.ts` looks almost like `appointment-search.ts`. The hard parts (dates, references, paging) are already shared in `search-params.ts`. What is left is the list of parameters for this resource, and a plain list per resource is easier to read than one clever function for all.

## Revision box

> **Every search** includes `visibleTo(user)`, and `count` uses the same `where`.
> **Paging needs a stable order** → end with `id`.
> **NULL matches no comparison.** Sorting is the only place it shows up.

## Gotchas

- A `cancelled` visit that never started also has no start, so it is at the top too. Use `status=` to leave it out.
- `date` is a **UTC** day (Lesson 29).

## Exercise

1. In Swagger, search as a doctor with `status=in-progress`. Then add `patient=` with a patient of another doctor.
2. Change `nulls` to `'last'`. Which tests fail?
3. On paper: how would you list only today's visits, using two `date` parameters? And using one?

## Check yourself

1. Why does a planned visit never match `date`?
2. What can go wrong with paging if the order has no `id`?
3. Why newest first here and earliest first for appointments?
4. What makes it impossible for `patient=` to show someone else's visits?
