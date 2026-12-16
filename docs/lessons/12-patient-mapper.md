# Lesson 12: The Patient mapper (row ↔ FHIR JSON)

**Date:** 2026-12-16
**Roadmap step:** `PatientMapper` (row ↔ FHIR JSON)
**Files:** [`src/fhir/patient/patient.mapper.ts`](../../apps/api/src/fhir/patient/patient.mapper.ts) · [`patient.mapper.spec.ts`](../../apps/api/src/fhir/patient/patient.mapper.spec.ts)
**Docs:** https://hl7.org/fhir/R4/patient.html · https://hl7.org/fhir/R4/datatypes.html#date · https://www.prisma.io/docs/orm/prisma-client/type-safety · https://www.prisma.io/docs/orm/prisma-client/special-fields-and-types/working-with-json-fields

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Mapper** | Code whose only job is converting one shape of data into another (here: DB row ↔ FHIR resource). No I/O, no side effects. | A `toViewModel(dto)` function used in an RxJS `map()` |
| **Data-mapping layer** | The rule that each layer has its own shape and only the mapper crosses between them. Controllers never see columns; the DB never sees raw client input. | Keeping API DTOs out of your components |
| **Prisma model type** | The TypeScript type Prisma generates for a row: `Patient` from `generated/prisma/client.js`. | Types from an OpenAPI code generator |
| **`Prisma.InputJsonValue`** | Prisma's type for "JSON you can write to a `Json` column". | (none) |
| **Import alias** | `import type { Patient as PatientRow }`: gives an imported name a local name, to avoid a clash. | Same TS feature |
| **Partial date** | FHIR `date` can be `"1990"`, `"1990-05"` or `"1990-05-20"`. | (none) |
| **Shallow copy** | `{ ...obj }`: a new top-level object; nested objects are still shared. | Same JS feature |

## 2. Why a mapper at all

We have two shapes for the same patient:

```
Database row (Prisma Patient)              API (FHIR Patient)
───────────────────────────────            ─────────────────────────────────
id           "7c9e…"            ────────▶  id: "7c9e…"
versionId    2                  ────────▶  meta.versionId: "2"
lastUpdated  2026-12-16T10:00Z  ────────▶  meta.lastUpdated: "2026-12-16T10:00:00.000Z"
resource     { name, birthDate, … }  ───▶  name, birthDate, … (spread in)
family, given, birthDate,                  (not returned: they are copies, only for search)
gender, active
```

Without a mapper, every service method would repeat "spread the JSON, add id, build meta", and every write would repeat "copy the names into columns". Then one day someone forgets one place and the search columns drift away from the JSON. With a mapper there is exactly **one** function per direction, with tests.

## 3. Plain functions, not a provider

Same question as Lesson 08: does it need **dependency injection**?

- No dependencies (no Prisma, no config, no logger).
- Same input → same output, nothing else happens (a *pure function*).
- Nothing to swap out in tests: you test it by calling it.

So it's two exported functions. The `PatientService` (next lesson) will import and call them directly. If one day the mapper needs config (e.g. a base URL), *then* it becomes an `@Injectable()`.

> The roadmap says "PatientMapper" because that's the role's name. The file is `patient.mapper.ts`; there is no class.

## 4. Code walkthrough

### The name clash

```ts
import type { Patient as FhirPatient } from '@medplum/fhirtypes';
import type { Prisma, Patient as PatientRow } from '../../generated/prisma/client.js';
```

Both packages export a type called `Patient`. Aliasing **both** keeps every line unambiguous: `PatientRow` is always the table, `FhirPatient` always the API resource.

### Row → FHIR: `toFhirPatient`

```ts
export function toFhirPatient(row: PatientRow): FhirPatient {
  const resource = row.resource as unknown as FhirPatient;
  return {
    ...resource,
    resourceType: 'Patient',
    id: row.id,
    meta: buildMeta(row.versionId, row.lastUpdated),
  };
}
```

- **The cast.** Prisma types the column as `JsonValue` (any JSON). TypeScript can't know it's a Patient. We can, because `toPatientData` is the only writer. `as unknown as` is the explicit "I know better" cast; it's allowed here because the reason is written next to it. (Real validation of *client* input comes with DTOs.)
- **Order matters.** `id` and `meta` come *after* the spread, so the columns always win even if the JSON somehow contained an old `id`. A test checks this.
- **`birthDate` comes from the JSON, not the column.** The Lesson 11 date trap (`@db.Date` returns midnight UTC) disappears: we never turn the column back into a string. This also keeps partial dates right: the JSON says `"1990"`, the column says `1990-01-01`, the API says `"1990"`.

**Rule:** the JSON is the source of truth. The columns are copies, only for searching.

### FHIR → row data: `toPatientData`

```ts
const resource = { ...patient };
delete resource.id;
delete resource.meta;
```

In FHIR the **server** assigns `id` and `meta`. Whatever the client sent there is dropped. We copy first so the caller's object isn't changed (a test checks this too). The copy is shallow, which is fine: we only remove top-level keys.

```ts
family: joinOrNull(names.map((name) => name.family)),
given:  joinOrNull(names.flatMap((name) => name.given ?? [])),
```

- `name` is an **array** of `HumanName` (official, maiden, nickname…), and each `given` is itself an array. `flatMap` turns `[["Rahim"], ["Rahima", "Begum"]]` into `["Rahim", "Rahima", "Begum"]`.
- All names go into the column, space-separated, so `name=khan` finds a patient by her maiden name too (decided in Lesson 11).
- `joinOrNull` drops `undefined` and blank strings and returns `null` when nothing is left. `null` (not `""`) means "no value" in SQL.

```ts
birthDate: toDateOrNull(patient.birthDate),
gender: patient.gender ?? null,
active: patient.active ?? true,
```

- **Partial dates:** `new Date("1990")` and `new Date("1990-05")` are read as **UTC** midnight at the start of the period. That's what we store. Garbage gives an "Invalid Date", which we turn into `null`.
- `active` defaults to `true`, same as the column default.
- Prisma wants `null` (not `undefined`) to *clear* a column on update. Returning `null` means the same object works for both create and update.

### `PatientWriteData`

Our own small interface listing exactly the columns the mapper fills. `id`, `versionId` and `lastUpdated` are missing on purpose: they belong to the database and the service, never to the client.

## 5. Tests

13 unit tests in `patient.mapper.spec.ts`, with a `makeRow()` helper that builds a realistic row and lets each test override one thing (a *test data builder*). They cover:

| Case | Why |
|---|---|
| Row → FHIR full shape | The basic contract |
| Partial `birthDate` round trip | JSON is the source of truth |
| Stale `id`/`meta` inside JSON | Columns win |
| Full Patient → columns | The basic contract |
| Client `id`/`meta` removed | Server-assigned in FHIR |
| Input not mutated | No surprising side effects |
| Several names | All names searchable |
| Names without family/given, blank strings | `null`, not `""` |
| Empty Patient | All defaults |
| `"1990"`, `"1990-05"`, `"1990-05-20"` (`it.each`) | Partial dates in UTC |
| Unreadable date | `null`, no crash |

> **Revision: `as unknown as T`.** A direct `x as T` is only allowed when the two types "sufficiently overlap". `FhirPatient` → `InputJsonValue` doesn't (FHIR types are interfaces without an index signature, and Prisma's JSON object type has one), so `tsc` refused it. Going through `unknown` forces it. Use it rarely, and always say why in a comment.

> **Revision: `filter` with a type guard.** `parts.filter((p): p is string => Boolean(p?.trim()))`. The `p is string` return type tells TypeScript the result is `string[]`, not `(string | undefined)[]`.

## Gotchas

- **Two `Patient` types.** If you see a weird error like "property `resource` does not exist on `Patient`", you've imported the wrong one. Always use the aliases.
- **Don't rebuild FHIR fields from search columns.** They're lossy (partial dates, joined names).
- **`delete` on a spread copy, never on the input.**
- **Prettier wraps long imports** onto several lines. Run `npm run format` rather than fixing them by hand.

## Exercise

1. Add a test: a Patient with `name: [{ family: 'Hossain' }, { family: 'Hossain' }]`. What does `family` become? Is the duplicate a problem for search? (Think about it before you change any code.)
2. `new Date('1990-05-20')` is UTC, but `new Date('1990-05-20T00:00')` is **local** time. Try both in the Node REPL (`node`) and compare `toISOString()`. Why does our mapper never hit the second case?
3. Write `toFhirPatient` again from memory, without looking, then run the tests.
4. What would break if `toFhirPatient` spread `...resource` **last** instead of first? Change it, run the tests, read which test fails, change it back.

## Check yourself

1. Why do we keep a database shape and an API shape separate, instead of returning the row?
2. Why are the mapper functions plain functions and not an `@Injectable()`?
3. Why are `id` and `meta` removed from the client's body?
4. Why does `toFhirPatient` read `birthDate` from the JSON and not from the column?
5. What does `flatMap` do in the `given` line, and why does `given` hold all names?
6. Why return `null` instead of `undefined` or `""` for missing values?
7. When is `as unknown as` acceptable?
