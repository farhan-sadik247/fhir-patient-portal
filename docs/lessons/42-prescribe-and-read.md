# Lesson 42: Writing and reading prescriptions

**Date:** 2026-12-23
**Roadmap step:** MedicationRequest module (part 3: create + read)
**Files:** [`medication-request.service.ts`](../../apps/api/src/fhir/medication-request/medication-request.service.ts) · [`medication-request-where.ts`](../../apps/api/src/fhir/medication-request/medication-request-where.ts) · [`medication-request.controller.ts`](../../apps/api/src/fhir/medication-request/medication-request.controller.ts)
**Docs:** https://www.prisma.io/docs/orm/prisma-client/queries/relation-queries#relation-filters · https://docs.nestjs.com/providers · https://hl7.org/fhir/R4/medicationrequest.html

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Relation filter** | A `where` on a linked row: "prescriptions whose patient ...". | `list.filter(p => rule(p.patient))`, but done in SQL |
| **Composed rule** | A rule built from another rule. | Calling one pure function from another |

## 2. The idea

Who may **see** a prescription is not the same as who may **write** it.

| | See | Write |
|---|---|---|
| Patient | their own | never |
| Doctor | all of their own patients, and all they wrote | only as themself, only for their own patients |
| Admin | all | all |

A doctor sees what **other** doctors prescribed. Two medicines can be dangerous together, so hiding one would be a risk. Visits are different: there a doctor sees only their own (Lesson 34).

## 3. Code walkthrough

### One rule built on another

```ts
const ofVisiblePatients = { patient: patientsVisibleTo(user) };
```

"The prescriptions of every patient you may see." `patientsVisibleTo` is from Lesson 37. If the meaning of "own patient" changes, prescriptions follow without an edit.

It works for all three roles:

| Role | `patientsVisibleTo` | So prescriptions |
|---|---|---|
| admin | `{}` | all |
| patient | `{ id: mine }` | mine |
| practitioner | has an appointment or a visit | of my patients |

Doctors get one more way in: `requesterId` is theirs. Otherwise a cancelled appointment could hide a prescription from the doctor who wrote it.

### The checks in `create`, cheapest first

1. Are you the requester? (no query) → 403
2. Is it `active`? (no query) → 400
3. Is it your patient? (1 query) → 403
4. Is the visit of this patient? (1 query) → 400
5. Do both people exist? (foreign keys, on insert) → 400

An unknown patient and someone else's patient give a doctor the same 403, so the answer never tells which ids are real.

### No imports in the module

`EncounterModule` imports `AppointmentModule` because it injects `AppointmentService`. Here we only use `patientsVisibleTo`, a **plain function**. A normal `import` is enough: Nest modules matter only for things Nest creates.

## Revision box

> **Relation filter:** `{ patient: { ...rule } }`.
> **See ≠ write.** Decide them separately for every resource.
> **Injected class** → import its module. **Plain function** → just import it.

## Try it yourself

In Swagger, log in as `dr.nusrat.karim@portal.test`, find Rahim with `GET /fhir/Patient?name=rahim`, get your own id from `GET /api/auth/me`, and post the example with those two ids. Remove `encounter` or use one of Rahim's visits.

## Exercise

1. Log in as Dr. Tanvir. Can you read what Nusrat prescribed to Rahim? Look at the seed data: why?
2. Remove the `requesterId` line from `prescriptionsVisibleTo`. Which tests fail?
3. On paper: write the SQL for "prescriptions of patients who have a visit with doctor X".

## Check yourself

1. Why may a doctor see another doctor's prescriptions but not their visits?
2. Why does `MedicationRequestModule` have no `imports`?
3. Why is the "are you the requester" check first?
4. Why the same 403 for an unknown patient?
