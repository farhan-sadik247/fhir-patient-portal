# Lesson 15: Reading FHIR search parameters

**Date:** 2026-12-16
**Roadmap step:** Search: `name`, `family`, `given`, `birthdate`, `gender`, `_count`, `_offset` (part 1 of 2: parsing; part 2, Lesson 16, queries the database and adds the route)
**Files:** [`src/fhir/common/search-params.ts`](../../apps/api/src/fhir/common/search-params.ts) · [`search-params.spec.ts`](../../apps/api/src/fhir/common/search-params.spec.ts) · [`src/fhir/patient/patient-search.ts`](../../apps/api/src/fhir/patient/patient-search.ts) · [`patient-search.spec.ts`](../../apps/api/src/fhir/patient/patient-search.spec.ts) · [FHIR_GUIDE.md](../FHIR_GUIDE.md#search-rules-all-resources)
**Docs:** https://hl7.org/fhir/R4/search.html (sections: string, token, date, prefix, combining, count, errors) · https://expressjs.com/en/api.html#app.settings.table (`query parser`)

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Search parameter** | A named filter a FHIR server supports for a resource (`family`, `birthdate`). It isn't always a field name: `name` searches family *and* given. | A query param your API documents |
| **Parameter type** | Decides how a parameter matches: **string**, **token**, **date**, reference, number... | (none) |
| **Modifier** | `:something` after the name that changes matching: `family:exact`, `family:contains`. | (none) |
| **Prefix** | Two letters before a date/number value: `ge1990`, `lt2000-06`. | (none) |
| **AND / OR** | Repeated parameter = AND, comma = OR. | (none) |
| **Partial date** | `1990` or `1990-05`: a *range* (the whole year/month), not one day. | (none) |
| **Lenient vs strict** | What a server does with unknown parameters: ignore them (lenient, the default) or reject them (strict, `Prefer: handling=strict`). | (none) |
| **Parse, don't validate** | Turn untyped input into a typed value once, at the edge; after that, code works with types that can't be wrong. | Mapping `queryParamMap` to a typed filter object |
| **Query parser** | How Express turns `?a=1&a=2` into `req.query`. Express 5 default: `simple` → `{ a: ['1', '2'] }`. | `URLSearchParams.getAll()` |

## 2. What a search URL means

```
GET /fhir/Patient?family=kh&birthdate=ge1990&birthdate=lt2000&gender=male,female&_count=10
                  └─string─┘ └────────────── date, AND ─────────┘ └─token, OR─┘    └paging┘
```

Read it as: family has a word starting with "kh" **AND** born on or after 1990-01-01 **AND** born before 2000-01-01 **AND** gender is (male **OR** female). 10 per page.

So each parameter's values are an **array of OR-groups, AND-ed together**:

```ts
export type AndOr<T> = T[][];

birthdate=ge1990&birthdate=lt2000   →  [[{gte: 1990-01-01}], [{lt: 2000-01-01}]]
gender=male,female                  →  [['male', 'female']]
```

Lesson 16 turns that directly into Prisma: outer array → `AND: [...]`, inner array → `OR: [...]`.

## 3. Parse, don't validate

The **validate** approach: check the strings are OK, then pass the *strings* on, and every later step parses them again (and may do it differently).

The **parse** approach: one function turns `req.query` (`Record<string, unknown>`) into a `PatientSearch` with real `Date`s, numbers and a fixed set of modes. If that succeeds, the rest of the code *cannot* get a bad date. If it fails, it's a 400 right at the edge, before any database work.

This is why the parsers **throw `BadRequestException`**. In Lesson 08 `parseReference` returned `undefined` because it would also be used on *our own* data (where a failure is a bug, not a 400). Search parsers only ever read client input, so a 400 is always the right answer.

## 4. Code walkthrough

### Two files, two levels

| File | Knows about | Reused by |
|---|---|---|
| `fhir/common/search-params.ts` | FHIR search rules: AND/OR, string modes, date prefixes, paging | every resource (Practitioner, Appointment, Observation...) |
| `fhir/patient/patient-search.ts` | Which parameters **Patient** supports and their types | Patient only |

The same split as `buildBundle` (common) vs the Patient mapper (resource-specific).

### `readSearchParams`: from `req.query` to a list

```ts
{ 'family:exact': 'Khan', birthdate: ['ge1990', 'lt2000'] }
→ [ { key: 'family:exact', name: 'family', modifier: 'exact', values: ['Khan'] },
    { key: 'birthdate',    name: 'birthdate',                   values: ['ge1990', 'lt2000'] } ]
```

- Express already turns repeats into an array (checked: `query parser` is `simple` in Express 5).
- `key.split(':', 2)` separates name and modifier.
- Empty values are dropped (`?family=`): FHIR says to ignore them.
- Anything that isn't a string (only possible with a different query parser, e.g. `a[b]=1` → object) is a 400.

### String parameters: three modes

```ts
export type StringMatchMode = 'start' | 'contains' | 'exact';
```

| URL | Mode | Matches "Hossain Khan"? |
|---|---|---|
| `family=kh` | `start` (default) | ✅ ("Khan" starts with "kh") |
| `family=ssa` | `start` | ❌ |
| `family:contains=ssa` | `contains` | ✅ |
| `family:exact=Khan` | `exact` | ❌ (whole value is "Hossain Khan") |

The FHIR spec's default is **starts with**. Because our search column holds *all* names, we apply it to the start of **any word**. FHIR_GUIDE said "partial" before. It now states the spec's rule.

### Token parameters

`gender=male,female` → `[['male', 'female']]`. An `allowed` list turns a typo (`femal`) into a 400 with the valid codes listed, instead of an empty result the client can't explain.

`_id` is also a token. Our ids are UUIDs, so a non-UUID is a 400. Otherwise it would reach Postgres and fail with P2007 (Lesson 13).

### Date parameters: prefixes and partial dates

A partial date is a **range**: `1990` = `[1990-01-01, 1991-01-01)` (start included, end excluded). Each prefix compares the column against that range:

```
                 1990-01-01          1991-01-01
                     │◄──── "1990" ────►│
  lt1990  ◄──────────┤                  │
  le1990  ◄─────────────────────────────┤
  eq1990             ├──────────────────┤
  ge1990             ├─────────────────────────────►
  gt1990                                ├──────────►
```

So every date search becomes `{ gte?, lt? }`, and Lesson 16 can pass that straight to Prisma (`birthDate: { gte, lt }`).

Things handled:
- **Impossible dates**: `1990-02-30` → JavaScript quietly turns it into March 2. We build the date, then check the month/day didn't change. If they did, it's a 400.
- **Rollover**: the end of `1990-12` is `1991-01-01`. "Month 12" rolls into the next year for us.
- **Years 0–99**: `Date.UTC(50, 0, 1)` is **1950** (an old JavaScript quirk). `utcDate()` uses `setUTCFullYear`, which doesn't have it.
- **Not supported → 400** (never silently ignored): `ne`, `sa`, `eb`, `ap`, and times (`1990-05-20T10:00`).

### Paging

`_count` default 20. Above 100 it becomes 100 (the spec lets a server return fewer than asked, so that's not an error). `_count=0` is allowed ("just the total"). Negative, decimal, repeated or comma values → 400.

### `parsePatientSearch`

```ts
switch (param.name) {
  case 'family':    search.families.push(...parseStringParam(param)); break;
  case 'birthdate': search.birthdates.push(...parseDateParam(param));  break;
  ...
  default: continue; // unknown → ignored, and not recorded
}
for (const value of param.values) search.applied.push([param.key, value]);
```

- **`push(...)`, not `=`**: `family=a&family:exact=B` are two *different keys* for the same field, and both must apply (AND). Pushing their groups into one array does that.
- **`applied`**: the `[key, value]` pairs we really used. The Bundle's `self` link (Lesson 16) is built from it, so the client can see that `?telecom=555` was ignored. The FHIR spec asks for exactly this.

## 5. Tests

52 new unit tests, mostly `it.each` tables: every string mode, AND/OR, every date prefix, partial dates, leap days, impossible dates, year 0050, unsupported prefixes, paging limits, unknown parameters, `applied`.

There's no database and no Nest testing module: they're pure functions, so they run in milliseconds. That's the payoff of keeping parsing separate from querying.

> **Revision: half-open ranges `[start, end)`.** "Start included, end excluded" makes ranges fit together with no gap and no overlap: 1990 = `[1990-01-01, 1991-01-01)`, 1991 = `[1991-01-01, 1992-01-01)`. It also avoids "23:59:59.999" hacks. Use `gte` + `lt`, not `gte` + `lte`.

> **Revision: `switch` with `continue` inside a `for`.** `break` leaves the `switch`; `continue` jumps to the next loop iteration, skipping the code after the `switch` (here: recording `applied`).

> **Revision: `as const`.** `['male', 'female'] as const` is a `readonly ['male', 'female']` tuple, not a `string[]`. Useful for fixed code lists; `(typeof GENDERS)[number]` would give the union `'male' | 'female' | ...`.

## Gotchas

- **`Date.UTC` with years 0–99** gives 19xx. Use `setUTCFullYear`.
- **JavaScript "fixes" impossible dates** (Feb 30 → Mar 2). Check the parts afterwards.
- **`family:exact` and `family` are different keys** in `req.query`. Don't look a parameter up by name only.
- **Unknown parameters are ignored, not errors.** If a search seems to ignore a filter, check the `self` link (Lesson 16): if the parameter isn't there, it wasn't applied.
- **Commas mean OR.** A value that really contains a comma would need `\,` escaping, which we don't support.

## Exercise

1. Without running it, write the `PatientSearch` you'd expect for `?name=rah,kar&name=khan&birthdate=1990-05&_count=500&foo=bar`. Then check it in a quick test.
2. Add a test for `gt1990-12-31`. What `gte` do you expect?
3. Why is `birthdate=le1990` `{ lt: 1991-01-01 }` and not `{ lte: 1990-12-31 }`? (Think about a column that could store times, like `lastUpdated`.)
4. Read the [FHIR search "errors" section](https://hl7.org/fhir/R4/search.html#errors). What would change if we supported `Prefer: handling=strict`?

## Check yourself

1. What do a repeated parameter and a comma mean in a FHIR search?
2. What are the three string match modes, and which is the default?
3. Why is a partial date a range, and what range is `1990-05`?
4. What `{ gte, lt }` do `gt1990` and `lt1990` give, and why?
5. What does "parse, don't validate" mean here? Why do these parsers throw instead of returning `undefined`?
6. Why are unknown parameters ignored, and how will the client know?
7. Why is `_count=500` not an error?
8. Why is the code split into `fhir/common/search-params.ts` and `fhir/patient/patient-search.ts`?
