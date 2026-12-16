# Lesson 16: Patient search: query, Bundle and paging

**Date:** 2026-12-16
**Roadmap step:** Search: `name`, `family`, `given`, `birthdate`, `gender`, `_count`, `_offset` (part 2 of 2; parsing was Lesson 15)
**Files:** [`src/fhir/patient/patient-where.ts`](../../apps/api/src/fhir/patient/patient-where.ts) · [`patient-where.spec.ts`](../../apps/api/src/fhir/patient/patient-where.spec.ts) · [`src/fhir/common/search-links.ts`](../../apps/api/src/fhir/common/search-links.ts) · [`search-links.spec.ts`](../../apps/api/src/fhir/common/search-links.spec.ts) · [`patient.service.ts`](../../apps/api/src/fhir/patient/patient.service.ts) · [`patient.controller.ts`](../../apps/api/src/fhir/patient/patient.controller.ts) · [`test/patient.e2e-spec.ts`](../../apps/api/test/patient.e2e-spec.ts)
**Docs:** https://docs.nestjs.com/controllers#query-parameters · https://www.prisma.io/docs/orm/prisma-client/queries/filtering-and-sorting · https://www.prisma.io/docs/orm/prisma-client/special-fields-and-types/working-with-json-fields · https://www.prisma.io/docs/orm/prisma-client/queries/transactions · https://hl7.org/fhir/R4/http.html#paging · https://www.postgresql.org/docs/17/functions-json.html (`@>`) · https://www.postgresql.org/docs/17/functions-matching.html#FUNCTIONS-LIKE

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **`@Query()`** | Parameter decorator: the parsed query string. With no name, the whole object. | `ActivatedRoute.queryParams` / `searchParams` in a Next.js page |
| **`where` composition** | Building a Prisma filter from small pieces: `AND: [...]`, `OR: [...]`, field filters. | Building an `HttpParams` object step by step |
| **`mode: 'insensitive'`** | Prisma's case-insensitive string filter (SQL `ILIKE` on Postgres). | (none) |
| **LIKE wildcards** | In SQL `LIKE`, `%` = any text, `_` = any one character. Escape them with `\` to mean themselves. | (none; like regex special characters) |
| **JSONB containment (`@>`)** | "Does this JSON contain that JSON?" Prisma: `array_contains`. | (none) |
| **`$transaction([...])`** | Runs several Prisma queries in one database transaction, returns their results in order. | `forkJoin([...])`, but on one DB connection inside BEGIN/COMMIT |
| **Offset pagination** | `skip` N rows, `take` M rows. Simple; slower for very deep pages. | `?page=3&size=20` |
| **Stable ordering** | An `orderBy` that never ties (ends with a unique column), so pages don't shuffle. | (none) |
| **`self` / `next` links** | URLs in the Bundle: the search as understood, and the next page. | A paginated API's `next` URL |

## 2. The whole search flow

```
GET /fhir/Patient?family=kh&birthdate=ge1990&_count=10
  │
  ▼ @Query()                  { family: 'kh', birthdate: 'ge1990', _count: '10' }   (raw strings)
  ▼ parsePatientSearch        PatientSearch { families: [[{start,'kh'}]], birthdates: [[{gte}]], count: 10, applied }   (Lesson 15)
  ▼ buildPatientWhere         { AND: [ {OR: [...]}, {OR: [{ birthDate: { gte } }]} ] }                                   (this lesson)
  ▼ PatientService.search     $transaction([ count({where}), findMany({where, orderBy, skip, take}) ])
  ▼ toFhirPatient             rows → FHIR Patients                                                                        (Lesson 12)
  ▼ buildSearchLinks          self + next URLs from applied + paging                                                      (this lesson)
  ▼ buildBundle               searchset Bundle with total, link, entry[].fullUrl                                          (Lesson 08)
```

Every step is a small function you can test by itself. Only `PatientService.search` touches the database.

## 3. Code walkthrough

### `buildPatientWhere`: the shapes line up

Lesson 15 stored each parameter as AND-of-ORs. Prisma's `where` has `AND` and `OR`. So:

```ts
for (const group of search.families) {
  and.push({ OR: group.map((match) => nameMatch('family', match)) });
}
for (const genders of search.genders) {
  and.push({ gender: { in: genders } });       // OR of exact values = `in`
}
for (const group of search.birthdates) {
  and.push({ OR: group.map((bound) => ({ birthDate: bound })) }); // { gte?, lt? } is Prisma's date filter
}
return { AND: and };
```

- **No filters → `{ AND: [] }`**: Prisma reads an empty AND as "true" (everything). But an empty **OR** is "false" (nothing). That's why Lesson 15's parser now also drops comma-only values like `?gender=,`. They would have produced `OR: []` and matched nobody.
- `name` = family **OR** given: each value turns into two conditions in the same OR group.

### The three string modes

```ts
// start (default): start of any word in "Hossain Khan"
{ OR: [ { family: { startsWith: 'kh', mode: 'insensitive' } },     // "Kh..." at the start
        { family: { contains: ' kh',  mode: 'insensitive' } } ] }   // " kh..." after a space

// contains
{ family: { contains: 'ss', mode: 'insensitive' } }

// exact: in the FHIR JSON, not the column
{ resource: { path: ['name'], array_contains: [{ family: 'Khan' }] } }
```

**Why `:exact` reads the JSON.** The `family` column joins all names: "Hossain Khan". Neither "Khan" nor "Hossain" equals that. Splitting the column on spaces would break multi-word names ("Van Der Berg"). The JSON still has each name separately, so we ask Postgres:

```sql
resource->'name' @> '[{"family": "Khan"}]'
-- "does the name array contain an object whose family is exactly Khan?"
```

JSONB containment matches *part* of an object (other keys like `use` and `given` don't matter) and *part* of an array. So `[{ given: ['Uddin'] }]` matches `{ given: ['Rahim', 'Uddin'] }`. It's case-sensitive and compares whole values, which is exactly FHIR's `:exact`. We checked all of this against Postgres before writing the code.

> This is the payoff of Lesson 11's decision to keep the **full FHIR JSON** in a JSONB column: a search the flat columns can't answer is still possible.

### LIKE wildcards: a bug caught before it shipped

Prisma turns `contains: 'x'` into `ILIKE '%x%'`. We tested whether Prisma escapes the value. **It doesn't.** `contains: '%'` matched every patient. So `?family:contains=%` would have returned everyone, and `_` would match any character.

```ts
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}
```

`\` is Postgres's default LIKE escape character, so `\%` means a literal percent sign. The backslash itself is escaped first (it's in the same character class), so `a\b` can't turn into an escape. The e2e test proves it: `family:contains=%25` (URL-encoded `%`) finds only "Zz%Test", and `family:contains=_` finds nothing.

> **Lesson:** "the library probably handles it" is a guess. A 20-line throwaway test against the real database turned it into a fact.

### `PatientService.search`: one transaction, stable order

```ts
const [total, rows] = await this.prisma.$transaction([
  this.prisma.patient.count({ where }),
  this.prisma.patient.findMany({ where, orderBy: SEARCH_ORDER, skip: search.offset, take: search.count }),
]);
```

- **Two queries, one transaction.** We need the total across *all* pages and the rows of *this* page. Running both in one transaction (one connection, BEGIN…COMMIT) keeps them close together. (Postgres's default isolation, READ COMMITTED, lets each statement see a fresh snapshot. A perfect match would need REPEATABLE READ. For a patient list, "close" is fine.)
- **The array form** (`$transaction([q1, q2])`) returns the results in the same order, like `Promise.all`. Prisma also has an interactive form (`$transaction(async (tx) => ...)`) for when step 2 depends on step 1. We'll need that in Phase 3 (appointment overlap check).
- **Stable order:** `family`, `given`, then **`id`**. Without a unique last column, two patients with the same names could swap places between page 1 and page 2, so one appears twice and the other never.
- `take: 0` (`_count=0`) returns no rows, so the Bundle has only `total`.

### `buildSearchLinks`

```ts
self: http://localhost:3001/fhir/Patient?family=kh&_count=10&_offset=0
next: http://localhost:3001/fhir/Patient?family=kh&_count=10&_offset=10   (only if offset + count < total)
```

Built from `search.applied` (Lesson 15), so `?foo=bar` is **not** in `self`. That's how the client can tell it was ignored. `URLSearchParams` does the encoding: `family:exact` becomes `family%3Aexact` and spaces become `+`. Both decode back correctly.

### The controller

```ts
@Get()
async search(@Query() query: Record<string, unknown>): Promise<Bundle<FhirPatient>> {
  const search = parsePatientSearch(query);                 // 400 on bad input
  const { total, patients } = await this.patientService.search(search);
  const links = buildSearchLinks({ baseUrl: this.baseUrl, resourceType: 'Patient', applied: search.applied, count: search.count, offset: search.offset, total });
  return buildBundle(patients, { baseUrl: this.baseUrl, total, ...links });
}
```

The same thin pattern: parse at the edge (controller), query in the service, shape the HTTP response here. `@Get()` and `@Get(':id')` don't conflict: `/fhir/Patient?x=1` has no extra path segment.

## 4. Tests

| Level | File | What |
|---|---|---|
| Unit | `patient-where.spec.ts` | Each mode's exact Prisma shape, `name` = family OR given, AND/OR, `in`, escaping |
| Unit | `search-links.spec.ts` | `self` contents and encoding, `next` only when more, none for `_count=0` or the last page |
| Unit | `patient.service.spec.ts` | `count` + `findMany` get the same `where`, order, skip/take; one `$transaction` |
| Unit | `patient.controller.spec.ts` | Query → Bundle with links and `fullUrl`; bad query → 400 before the service |
| e2e | `patient.e2e-spec.ts` | 4 seeded patients, 15 search cases, paging by **following the `next` link**, `_count=0`, unknown params, 400s |

The e2e seeds four patients and adds `_id=<their ids>` to every search, so results don't depend on whatever else is in your dev database. Everything is deleted in `afterAll`. The table was empty after the run.

> **Revision: faking `$transaction`.** `vi.fn((queries) => Promise.all(queries))`: the fake `count` and `findMany` return promises, and the fake transaction just awaits them. Enough to check that the service passes the right queries.

> **Revision: `new URL(next.url)`.** Parses an absolute URL into parts. `url.pathname + url.search` gives `/fhir/Patient?...`, which supertest can request against the test server.

## Try it yourself

Create a few patients with the Lesson 14 curl command (different names, genders, birth dates), then:

```bash
curl "http://localhost:3001/fhir/Patient?family=kh"
curl "http://localhost:3001/fhir/Patient?birthdate=ge1980&birthdate=lt2000&gender=male,female"
curl "http://localhost:3001/fhir/Patient?_count=1"          # follow the "next" link by hand
curl "http://localhost:3001/fhir/Patient?_count=0"          # total only
curl "http://localhost:3001/fhir/Patient?family:exact=Khan"
curl "http://localhost:3001/fhir/Patient?birthdate=banana"  # 400 OperationOutcome
```

(PowerShell: `curl.exe`, and keep the URL in double quotes because of `&`.)

## Gotchas

- **`OR: []` matches nothing; `AND: []` matches everything.** Never build an empty OR group.
- **Prisma doesn't escape `%` and `_`** in `contains`/`startsWith`/`endsWith`. Use `escapeLike`.
- **Always end `orderBy` with a unique column** when paging.
- **Exact name matching uses the JSON**, so it doesn't use the search columns or an index. Fine at our size. A GIN index on `resource` would help later.
- **Offset paging gets slower for deep pages** (`skip: 100000` still reads those rows). Fine for a portal. Cursor paging is the fix if it ever matters.

## Exercise

1. Remove `escapeLike` from `nameMatch` and run `npm run test:e2e`. Which tests fail, and what did they return?
2. Remove `{ id: 'asc' }` from `SEARCH_ORDER`. Why do the tests probably *still* pass? Describe data that would make paging go wrong.
3. Run `npx prisma studio` (or `psql`) and write the SQL for `family:exact=Khan` yourself with `@>`.
4. Add `active` as a search parameter (token, `true`/`false`) on paper: which files change? (Parser, where, FHIR_GUIDE, tests.)

## Check yourself

1. How do the AND-of-OR groups from Lesson 15 map onto Prisma's `where`?
2. Why does `:exact` search the JSON instead of the `family` column?
3. What does `@>` (JSONB containment) check? Why does `[{ given: ['Uddin'] }]` match a name with two given names?
4. What would `family:contains=%` have returned without `escapeLike`, and why?
5. Why do `count` and `findMany` run in one `$transaction`?
6. Why must the last `orderBy` column be unique?
7. When is there a `next` link? Why is `?foo=bar` missing from `self`?
8. Why does an empty `OR` match nothing, and how did that change Lesson 15's parser?
