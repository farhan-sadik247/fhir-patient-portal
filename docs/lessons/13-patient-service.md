# Lesson 13: `PatientService`: create, read, update

**Date:** 2026-12-16
**Roadmap step:** `POST /fhir/Patient`, `GET /fhir/Patient/:id`, `PUT /fhir/Patient/:id` (part 1 of 2: the service; the controller is Lesson 14)
**Files:** [`src/fhir/patient/patient.service.ts`](../../apps/api/src/fhir/patient/patient.service.ts) · [`patient.service.spec.ts`](../../apps/api/src/fhir/patient/patient.service.spec.ts) · [`patient.module.ts`](../../apps/api/src/fhir/patient/patient.module.ts) · [`app.module.ts`](../../apps/api/src/app.module.ts)
**Docs:** https://docs.nestjs.com/providers · https://docs.nestjs.com/exception-filters#built-in-http-exceptions · https://hl7.org/fhir/R4/http.html · https://www.prisma.io/docs/orm/prisma-client/queries/crud · https://www.prisma.io/docs/orm/reference/error-reference

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Domain service** | A service holding the business rules of one resource (here: id assigned by the server, version +1 on update, 404 when missing). | `HeroService` that injects `HttpClient` |
| **FHIR interactions** | The standard REST operations: `create` (POST), `read` (GET by id), `update` (PUT), `search`... | (none; a fixed REST contract) |
| **Atomic operation** | Happens completely or not at all, with no gap where another request can slip in. | (none) |
| **Race condition** | A bug where the result depends on which of two requests runs first. | Two `subscribe`s writing the same state |
| **Prisma error code** | `PrismaClientKnownRequestError` has a `code` such as `P2025` (record not found) or `P2007` (invalid value for the column type). | `HttpErrorResponse.status` |
| **`increment`** | Prisma's atomic update: `{ versionId: { increment: 1 } }` → SQL `SET "versionId" = "versionId" + 1`. | (none) |
| **`exports` (module)** | Makes a module's providers injectable in modules that import it. | `exports` in an `NgModule` |

## 2. Where the service sits

```
HTTP request
   │
   ▼
PatientController   (Lesson 14: routes, status codes, Location header, ParseUUIDPipe)
   │  calls
   ▼
PatientService      (this lesson: FHIR rules)
   │  uses                         │  uses
   ▼                               ▼
PrismaService (database)     patient.mapper.ts (row ↔ FHIR, Lesson 12)
```

The service doesn't know about HTTP: no `@Get`, no status codes, no `Request`. It throws `NotFoundException`, and the global `FhirExceptionFilter` (Lesson 09) turns that into an `OperationOutcome` with status 404. That's why the service can be tested with no web server at all.

## 3. Code walkthrough

### Injecting Prisma

```ts
@Injectable()
export class PatientService {
  constructor(private readonly prisma: PrismaService) {}
```

The same as `HealthService`. `PrismaModule` is `@Global()`, so `PatientModule` doesn't need to import it. Nest sees the constructor parameter's type, finds the one `PrismaService` instance and passes it in.

### create

```ts
const row = await this.prisma.patient.create({ data: toPatientData(patient) });
return toFhirPatient(row);
```

The mapper drops the client's `id`/`meta`. **Prisma Client** creates the UUID (`@default(uuid())` runs in Prisma, not in Postgres, which is why the SQL column has no default; see Lesson 11), `versionId` defaults to 1, and `@updatedAt` sets `lastUpdated`. The service code is two lines because the mapper and the schema do the work.

### read

```ts
const row = await this.prisma.patient.findUnique({ where: { id } });
if (!row) throw notFound(id);
```

`findUnique` returns `null` when nothing matches. It does **not** throw. So the check is ours.

### update: one query, not two

The obvious version:

```ts
// ❌ two queries
const existing = await this.prisma.patient.findUnique({ where: { id } });
if (!existing) throw notFound(id);
await this.prisma.patient.update({ where: { id }, data: { ..., versionId: existing.versionId + 1 } });
```

Problems:
1. **Race condition.** Two PUTs arrive at once. Both read `versionId: 3`, both write `4`. One update is lost and the version history is wrong.
2. Two round trips to the database.

Our version:

```ts
const row = await this.prisma.patient.update({
  where: { id },
  data: { ...toPatientData(patient), versionId: { increment: 1 } },
});
```

`increment` makes the **database** compute `versionId + 1` inside the same `UPDATE`, so two updates give 4 and then 5. If the row doesn't exist, `update` throws `PrismaClientKnownRequestError` with code **`P2025`**, which we turn into a 404:

```ts
} catch (error) {
  if (isRecordNotFound(error)) throw notFound(id);
  throw error;
}
```

**Rethrow everything else.** Catching every error and calling it "not found" would hide real bugs (a lost connection would look like a 404). Unknown errors go to the filter, which logs them and returns a 500 without leaking details.

> FHIR also has **optimistic locking**: the client sends `If-Match: W/"3"`, and the server refuses the update (412) if the version has changed. It's the full fix for "two people edited the same record". Not in our scope yet, but `versionId` is what makes it possible later.

### update replaces the whole resource

PUT in FHIR is a **full replace**, not a merge. In the real-database check, the first version had `birthDate: "1985"`. The update body had no `birthDate`, and afterwards both the JSON and the `birthDate` column were empty. That's correct. A partial change would be `PATCH`, which we don't support.

### No create-on-PUT

FHIR allows `PUT /Patient/abc` to *create* a patient with id `abc` if it doesn't exist ("update as create"). Our server assigns all ids (CLAUDE.md), so we don't support it: an unknown id is a 404.

### The module

```ts
@Module({ providers: [PatientService], exports: [PatientService] })
export class PatientModule {}
```

`exports` is there for Phase 2. Registering a user will create a Patient, so `AuthModule` will import `PatientModule` and inject `PatientService`. `AppModule` imports `PatientModule` now. With no controller yet it adds no routes, but Nest creates the service at startup, which proves the DI wiring works.

## 4. Tests

### Unit tests (no database)

```ts
prisma = { patient: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn() } };
service = new PatientService(prisma as unknown as PrismaService);
```

A fake containing only the three methods we call, just like `HealthService`'s test. There's no `Test.createTestingModule`: the service has one constructor parameter, so `new` is simpler.

| Test | Checks |
|---|---|
| create | Mapper output goes to Prisma; the DB's id and version come back |
| findById found | Right `where`; result mapped |
| findById missing | `NotFoundException` with `Patient/<id> not found` |
| update | `versionId: { increment: 1 }` sent; new version returned |
| update P2025 | Becomes `NotFoundException` |
| update other error | Same error object rethrown (`rejects.toBe(boom)`) |

For the P2025 test we build a real Prisma error:

```ts
new Prisma.PrismaClientKnownRequestError('Record not found', { code: 'P2025', clientVersion: 'test' });
```

It has to be the real class, because the service checks `instanceof`.

### Checked against the real database

A fake only proves the code does what we *think* Prisma does. So a throwaway e2e test (deleted afterwards) ran the service against Postgres:

| Check | Result |
|---|---|
| create with client `id: "nope"` | DB UUID used, `versionId` "1" |
| read | Same JSON as create |
| update | `versionId` "2", search columns recomputed, old `birthDate` gone (full replace) |
| update an unknown UUID | `NotFoundException` (so Prisma 7 really throws P2025) ✅ |
| read an unknown UUID | `NotFoundException` |
| read `"xyz"` (not a UUID) | **`PrismaClientKnownRequestError` P2007**: would be a **500** ⚠️ |
| cleanup | Test row deleted, 0 left |

The last row is next lesson's job: `ParseUUIDPipe` rejects a bad id with a 400 **before** it reaches the service. (It also answers the Lesson 11 exercise 4 question.)

> **Revision: `rejects.toThrow(x)` vs `rejects.toBe(x)` vs `rejects.toBeInstanceOf(C)`.** `toThrow(new NotFoundException('msg'))` compares the class and message. `toBe(boom)` checks it is the *same object* (proves we rethrew, not wrapped). `toBeInstanceOf(NotFoundException)` checks only the class.

> **Revision: `expect.objectContaining({...})`.** Matches an object that has *at least* these keys. Used because we only care about some of the `data` fields Prisma receives.

## Gotchas

- **`findUnique` returns `null`; `update` throws.** Different Prisma methods report "not found" differently.
- **Don't catch-all.** Translate only the error you expect (P2025). Rethrow the rest.
- **Malformed ids reach Postgres as P2007 (500)** until the controller validates them.
- **PUT is a full replace.** Fields left out of the body are removed.

## Exercise

1. In `psql`, run two updates by hand and watch `versionId`: `update "Patient" set "versionId" = "versionId" + 1 where id = '...';`. (Create a patient first through a throwaway script, or wait for Lesson 14's POST.)
2. Change `update` to the "find, then update" version and write down, step by step, how two simultaneous PUTs could both end at the same version. Then change it back.
3. Remove `throw error;` from the catch block. Which test fails, and what would users see for a database outage?
4. Find P2025 and P2007 in the [Prisma error reference](https://www.prisma.io/docs/orm/reference/error-reference). Which other codes might we meet later (hint: unique constraints, for user emails in Phase 2)?

## Check yourself

1. Why does the service throw `NotFoundException` instead of returning `null` or setting a status code?
2. Why is `versionId: { increment: 1 }` better than reading the version and adding 1 in JavaScript?
3. Why do we rethrow errors that aren't P2025?
4. What does `exports: [PatientService]` allow, and who will need it?
5. What does FHIR "update as create" mean, and why don't we support it?
6. Why did the unit tests pass but we still checked against a real database?
7. What happens today if someone calls `findById('xyz')`? What will fix it?
