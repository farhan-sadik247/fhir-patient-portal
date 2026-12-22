# Lesson 34: Recording and reading an encounter

**Date:** 2026-12-22
**Roadmap step:** Encounter module (part 3: create + read)
**Files:** [`encounter.service.ts`](../../apps/api/src/fhir/encounter/encounter.service.ts) · [`encounter.controller.ts`](../../apps/api/src/fhir/encounter/encounter.controller.ts) · [`visible-to.ts`](../../apps/api/src/fhir/common/visible-to.ts) · [`encounter.e2e-spec.ts`](../../apps/api/test/encounter.e2e-spec.ts)
**Docs:** https://docs.nestjs.com/modules · https://docs.nestjs.com/controllers · https://hl7.org/fhir/R4/http.html#create

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Referential integrity** | Every link points to a row that exists. Foreign keys guarantee it. | (none) |
| **Consistency between rows** | Linked rows also *agree* (same patient, same doctor). Our own code guarantees it. | (none) |
| **Refactoring** | Changing where or how code is written without changing what it does. | Moving a function to a shared `utils` file |

## 2. The idea

Four layers each answer one question:

| Layer | Question | Error |
|---|---|---|
| `@Roles` guard | May this role call the route? | 403 |
| Zod schema | Is the shape right? | 400 |
| Service | Is it your visit? Does the appointment fit? | 403 / 400 |
| Database | Does the person exist? Is the appointment already used? | 400 / 409 |

## 3. Code walkthrough

### The module

`EncounterModule` lists its controller and service, and `AppModule` imports it. Without that import, Nest doesn't know the route exists and you get a 404. It doesn't import `PrismaModule`, because that one is global (Lesson 04).

### Create

```ts
const data = toEncounterData(encounter);
assertMayRecord(data, user);            // 403, no query
await this.assertAppointmentFits(data); // 400, one query
await this.prisma.encounter.create({ data });
```

The cheapest check comes first.

### Does the appointment fit?

```ts
appointment.findFirst({ where: { id: appointmentId, patientId, practitionerId } })
```

The foreign key only proves that the appointment **exists**. It could be Ayesha's while the encounter says Rahim. So we look for an appointment with this id **and** these two people.

"Unknown" and "someone else's" get the same message, so a doctor can't test which ids are real.

### One encounter per appointment

No check in the service. The unique index refuses the second one, and we translate P2002 into a 409. Same idea as emails in Lesson 19: two requests at once can't both win.

### Walk-ins

No `appointment` means no appointment check. A doctor may record a walk-in for **any** patient, because a first visit has to start somewhere.

### Shared code

`visibleTo` and `uniqueViolationIndex` moved to `fhir/common`, unchanged.

## Revision box

> **Foreign key** = the row exists. **Service** = the rows agree.
> **Unique index** = the race-safe way to say "only one".
> **New module** → add it to `AppModule`.

## Gotchas

- **Known gap until Lesson 35:** creating an encounter that is already `finished` does not change the appointment yet. It stays `booked`.
- When practitioners are limited to their own patients, a walk-in will give a doctor access to that patient. Decide then whether that's acceptable.
- In tests, delete encounters before appointments.

## Exercise

1. In Swagger, log in as a seeded doctor and record a walk-in. Then read it as that patient, and as another one.
2. Remove `EncounterModule` from `AppModule`. What does `POST /fhir/Encounter` return?
3. Remove `patientId` from the `where` in `assertAppointmentFits`. Which e2e test fails?

## Check yourself

1. Why isn't the foreign key enough for the appointment link?
2. Why is there no "does it already have an encounter?" query?
3. Why does the ownership check run before any query?
4. Why do an unknown appointment and someone else's give the same message?
