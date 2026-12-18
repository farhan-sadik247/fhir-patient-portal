# Lesson 23: The Practitioner module (a second FHIR resource)

**Date:** 2026-12-18
**Roadmap step:** Practitioner module (same pattern as Patient)
**Files:** [`src/fhir/practitioner/`](../../apps/api/src/fhir/practitioner/) · [`prisma/schema.prisma`](../../apps/api/prisma/schema.prisma) · [`common/name-where.ts`](../../apps/api/src/fhir/common/name-where.ts) · [`common/name-columns.ts`](../../apps/api/src/fhir/common/name-columns.ts) · [`common/datatypes.schema.ts`](../../apps/api/src/fhir/common/datatypes.schema.ts) · [`test/practitioner.e2e-spec.ts`](../../apps/api/test/practitioner.e2e-spec.ts)
**Docs:** https://hl7.org/fhir/R4/practitioner.html · https://hl7.org/fhir/R4/datatypes.html#CodeableConcept · https://docs.nestjs.com/modules#feature-modules · https://www.prisma.io/docs/orm/prisma-migrate

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Practitioner** | FHIR's resource for a person who provides care: doctor, nurse, pharmacist... | (none) |
| **Feature module** | One module that holds everything for one feature. | A lazy-loaded Angular feature folder |
| **CodeableConcept** | A FHIR datatype for "a concept": plain `text`, official codes (`coding`), or both. | (none) |
| **Rule of two** | Share code when a *second* real user appears, not before. | Moving a component to `shared/` once two pages use it |
| **Allow-list** | List who MAY; everyone else is refused. Safer than listing who may not. | (none) |

## 2. The seven files of a resource

| File | Job |
|---|---|
| `practitioner-search.ts` | URL query → typed, checked search |
| `practitioner-where.ts` | typed search → Prisma `where` |
| `practitioner.mapper.ts` | row ↔ FHIR JSON |
| `practitioner.schema.ts` | is the body valid? (Zod) |
| `practitioner.service.ts` | the rules: 404, version + 1, who may update |
| `practitioner.controller.ts` | HTTP: routes, roles, Bundle |
| `practitioner.module.ts` | tells Nest which classes belong together |

Every later resource has the same seven (plus `examples.ts` for Swagger).

## 3. What's different from Patient

| | Patient | Practitioner |
|---|---|---|
| Read one | own record, staff | everyone logged in |
| Search | staff | everyone logged in |
| Update | self, admin | self, admin |
| `POST` | admin | none yet (the admin endpoint creates doctor + account together) |
| Search by | names, birth date, gender | `name`, `active` |
| Required | name, gender, birth date | name |

A doctor's profile is open because patients need it to choose a doctor. So `findById` takes no `user` here.

## 4. Code walkthrough

### The database link

```prisma
practitionerId String?       @unique @db.Uuid
practitioner   Practitioner? @relation(fields: [practitionerId], references: [id], onDelete: Restrict)
```

Same as `patientId` from Lesson 19. The id also travels in the token (`{ sub, role, patientId, practitionerId }`), because the ownership check needs it.

### The allow-list

```ts
const isAdmin = user.role === 'admin';
const isSelf = user.role === 'practitioner' && user.practitionerId === id;
if (!isAdmin && !isSelf) throw new ForbiddenException(...);
```

Compare with Patient's check: "if you're a patient and it's not yours, refuse". That lets every other role through, which we needed there because staff may read patients. Here nobody else may update, so we list who *may*. If we add a `receptionist` role later, it's refused until someone decides otherwise.

`@Roles('practitioner', 'admin')` already stops patients at the door. The service checks again, because it must be safe for every caller.

### Boolean search

`active` is a token with two values. Prisma has no `in` for booleans, so `active=true,false` becomes `OR: [{ active: true }, { active: false }]`.

### What we shared, and what we didn't

**Shared** (`fhir/common`), because it's the same FHIR concept in both: name search, name columns, the `HumanName`, `ContactPoint` and `date` checks, `_id` parsing, the P2025 check, Swagger helpers.

**Not shared:** services, controllers, mappers. They look alike today, but their rules already differ, and every new resource will differ more. A generic `BaseFhirService<T>` would save some lines and be much harder to read.

## 5. Tests

- Unit: search and where (9), mapper (6), schema (9), service (10), controller (4).
- e2e (16): a patient reads and searches doctors; a doctor edits their own profile; an admin edits any; another doctor and a patient get 403 and the row stays at version 1.

**Proved by breaking the code:** when any practitioner counts as "self", the "403 for another practitioner" test fails.

One e2e case is sneaky on purpose: a *patient* whose `patientId` equals the doctor's id. Comparing ids without also comparing roles would be a bug.

## Try it yourself

There's no route to create a doctor yet, so add one with `npx prisma studio` (in `apps/api`): open `Practitioner`, add a row with `resource` = `{"resourceType":"Practitioner","name":[{"family":"Karim","given":["Nusrat"]}]}`, `family` = `Karim`, `given` = `Nusrat`. Then in Swagger, with a patient's token, search `name=kar`.

## Gotchas

- **Adding a row by hand skips the mapper.** If you forget `family`, the doctor exists but `name=` never finds them.
- **`false || true` is `true`.** For optional booleans use `??`.
- **Run commands from `apps/api`.** From the repo root, `npx` downloads a different `tsc` and a newer Vitest.
- **`prisma migrate dev` asks a question** when a migration has a warning (here: the new unique index). It needs a real terminal.

## Exercise

1. Without looking, list the seven files and what each does.
2. Add the search parameter `family` to Practitioner, with a test. Which files change?
3. A doctor can currently change their own `active` and `qualification`. Should they? Where would you put a rule against it?

## Check yourself

1. Why does `findById` take a `user` in PatientService but not here?
2. What's safer about an allow-list?
3. Why is there no `POST` route yet?
4. When do we move code to `fhir/common`?
5. Why isn't comparing `user.practitionerId === id` enough without the role?
