# Lesson 33: Encounter schema and mapper

**Date:** 2026-12-22
**Roadmap step:** Encounter module (part 2: schema + mapper)
**Files:** [`encounter.schema.ts`](../../apps/api/src/fhir/encounter/encounter.schema.ts) · [`encounter.mapper.ts`](../../apps/api/src/fhir/encounter/encounter.mapper.ts) · [`datatypes.schema.ts`](../../apps/api/src/fhir/common/datatypes.schema.ts)
**Docs:** https://hl7.org/fhir/R4/encounter.html · https://zod.dev/api#refinements

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Coding** | One code: `system` (who defined it), `code`, `display` (readable text). | (none) |
| **`AMB`** | Ambulatory: the patient comes in and goes home the same day. | (none) |
| **`subject`** | FHIR's word for who a record is about. Here, the patient. | (none) |
| **Period** | A `start` and an `end`. | (none) |
| **Cross-field rule** | A check that needs two fields at once. | A validator on the `FormGroup`, not on one `FormControl` |

## 2. The idea

The **schema** is the doorman: it checks the shape of the body. The **mapper** is the translator between FHIR JSON and table columns. Same split as Appointment (Lesson 27).

| | Appointment | Encounter |
|---|---|---|
| Patient | in `participant[]` | in `subject` |
| Practitioner | `participant[].actor` | `participant[].individual` |
| Times | `start`, `end` | `period.start`, `period.end` |

## 3. Code walkthrough

### References

`referenceTo('Patient')` is a function that returns a schema, used for `subject` and `appointment`. It checks the shape `Patient/<UUID>`. Whether that patient exists is checked by the foreign key when we save.

`hasExactlyOne` moved to `fhir/common`, because two resources use it now.

### Status needs a time

| Status | `period.start` | `period.end` |
|---|---|---|
| `planned`, `cancelled` | optional | optional |
| `in-progress` | required | optional |
| `finished` | required | required |

This is our rule, not FHIR's. It compares `status` with `period`, so the `.refine()` is on the whole object, and `path` says which field gets the error.

### The mapper: `null`, not `undefined`

```ts
appointmentId: findId('Appointment', ...) ?? null,
```

In a Prisma **update**:

| Value | Meaning |
|---|---|
| `undefined` | Leave the old value |
| `null` | Clear it |

`PUT` replaces everything. With `undefined`, removing the appointment from an encounter would change the JSON but not the column, and the two would disagree.

## Revision box

> **Schema** = is the shape right? **Foreign key** = does it exist? **Service** = is it allowed?
> **Prisma:** `undefined` = don't touch, `null` = empty.
> **Cross-field rule** → `.refine()` on the object, with a `path`.

## Gotchas

- Zod runs an object's `.refine()` only when its fields have no type errors. A body with several mistakes may show the period error only after the others are fixed.
- `class` is a reserved word in JavaScript. `encounter.class` works, but `const { class } = encounter` doesn't.

## Exercise

1. Change `?? null` to nothing. Does TypeScript complain? Which test fails?
2. Add the FHIR status `arrived`. Should it need a `period.start`? Write the test first.
3. From memory, write `toFhirEncounter`. Why do `id` and `meta` come last?

## Check yourself

1. Why is `Patient/xyz` refused, though it's a legal FHIR reference?
2. Why can't the "finished needs an end" rule sit on `period`?
3. What catches an appointment id that doesn't exist?
4. When does `undefined` instead of `null` cause a bug?
