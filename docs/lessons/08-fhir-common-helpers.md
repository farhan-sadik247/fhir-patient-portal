# Lesson 08: FHIR common helpers (Bundle, Meta, Reference)

**Date:** 2026-12-16
**Roadmap step:** `fhir/common`: `buildBundle()`, `buildMeta()`, `parseReference()`
**Files:** [`src/fhir/common/`](../../apps/api/src/fhir/common): `meta.ts`, `bundle.ts`, `reference.ts` and a `.spec.ts` for each
**Docs:** https://hl7.org/fhir/R4/bundle.html · https://hl7.org/fhir/R4/search.html#bundle · https://hl7.org/fhir/R4/references.html · https://hl7.org/fhir/R4/resource.html#Meta · https://docs.nestjs.com/providers

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Bundle** | A FHIR resource that holds other resources. Used for search results, batches, documents... | A paged API response wrapper `{ items, total, next }` |
| **`searchset`** | The Bundle `type` for search results. Others (`transaction`, `document`...) are out of scope. | (none) |
| **`total`** | Number of matches across **all** pages, not the length of this page. | `totalCount` in a paged API |
| **`link`** | Paging links: `self` (this page), `next` (the next one, missing on the last page). | `Link` headers / `next` cursor |
| **`entry`** | List of `{ fullUrl, resource, search }`, one per result. | `items` |
| **`fullUrl`** | The **absolute** URL of the entry's resource: `http://localhost:3001/fhir/Patient/<id>`. | (none) |
| **`search.mode`** | `match` = matched the search; `include` = added by `_include` (we don't support it). | (none) |
| **Reference** | How one resource points to another: `{ "reference": "Patient/<id>" }`. | A foreign key, but as a URL path |
| **Relative reference** | `Type/id`, on the same server. The only kind we support. | (none) |
| **Plain function** | An exported function with no Nest decorators. Imported directly, never injected. | A pure util like `formatDate()` |
| **Provider** | A class Nest creates and injects (`@Injectable()`). Worth it when it has dependencies or needs faking in tests. | An `@Injectable()` service |

## 2. Why plain functions, not a `FhirService`

```ts
// ❌ What we did NOT write
@Injectable()
export class FhirHelpersService {
  buildMeta(...) { ... }
}

// ✅ What we wrote
export function buildMeta(version: number, lastUpdated: Date): Meta { ... }
```

Ask: **does it need anything injected?** These helpers need no database, config or logger. Same input → same output (a **pure function**). As a provider you'd have to add it to a module, inject it everywhere, and fake it in tests, all for no gain. As a function you `import` it and call it, and the test is one line.

Use a provider when the code **has dependencies** (`HealthService` needs `PrismaService`) or when you'd want to **swap it in tests**. Angular is the same: `DatePipe`-style logic goes in a util file, HTTP calls go in a service.

No module file, no `AppModule` change: Nest doesn't need to know these exist.

## 3. Code walkthrough

### [`meta.ts`](../../apps/api/src/fhir/common/meta.ts)

```ts
export function buildMeta(version: number, lastUpdated: Date): Meta {
  return {
    versionId: String(version),
    lastUpdated: lastUpdated.toISOString(),
  };
}
```

The database will store `version` as an integer (easy to `+ 1` on update) and `updatedAt` as a timestamp. FHIR wants **strings**. `toISOString()` always gives UTC with a `Z` at the end, whatever the server's time zone. The test checks this with a `+06:00` (Dhaka) time.

### [`bundle.ts`](../../apps/api/src/fhir/common/bundle.ts)

```ts
export function buildBundle<T extends Resource>(
  resources: T[],
  options: BuildBundleOptions,   // { baseUrl, total, selfUrl, nextUrl? }
): Bundle<T> {
  const baseUrl = options.baseUrl.replace(/\/$/, '');

  const link: BundleLink[] = [{ relation: 'self', url: options.selfUrl }];
  if (options.nextUrl) {
    link.push({ relation: 'next', url: options.nextUrl });
  }

  return {
    resourceType: 'Bundle',
    type: 'searchset',
    total: options.total,
    link,
    entry: resources.map((resource) => {
      if (!resource.id) {
        throw new Error(`Cannot add a ${resource.resourceType} without an id to a Bundle`);
      }
      return {
        fullUrl: `${baseUrl}/${resource.resourceType}/${resource.id}`,
        resource,
        search: { mode: 'match' },
      };
    }),
  };
}
```

| Part | Why |
|---|---|
| `<T extends Resource>` | **Generic.** Pass `Patient[]`, get `Bundle<Patient>`. Then `bundle.entry[0].resource` is a `Patient`, not "some resource". `extends Resource` means T must be a FHIR resource. |
| `options` object | Four values, one optional. Named options read better than `buildBundle(list, url, 45, self, next)`. |
| `replace(/\/$/, '')` | Removes one trailing `/`, so `.../fhir/` doesn't produce `.../fhir//Patient/...`. |
| `nextUrl` optional | Only added when there's another page. The service (later) decides that from `_count` and `_offset`. |
| `throw` when `id` is missing | Every stored resource has an id. A missing one is **our bug** (a mapper forgot it), not bad client input. Fail loudly so a test catches it. |
| `search: { mode: 'match' }` | Recommended by the spec for search results. |

**Why `fullUrl` is absolute.** The R4 spec defines `fullUrl` as an absolute URL, so a client can use it directly. Our FHIR_GUIDE example had `/fhir/Patient/...`; it's now fixed. The helper doesn't know the server's address, so the controller passes `baseUrl` in (from the request or config, decided when we write the first search endpoint).

### [`reference.ts`](../../apps/api/src/fhir/common/reference.ts)

```ts
const RELATIVE_REFERENCE = /^([A-Z][A-Za-z]+)\/([A-Za-z0-9\-.]{1,64})$/;

export function parseReference(reference: string, expectedType?: string): ParsedReference | undefined {
  const match = RELATIVE_REFERENCE.exec(reference);
  if (!match) return undefined;

  const [, type, id] = match;
  if (expectedType && type !== expectedType) return undefined;

  return { type, id };
}
```

The regex, piece by piece:

| Piece | Means |
|---|---|
| `^ ... $` | The **whole** string must match, not just part of it. Without these, `"xPatient/abc/extra"` would sneak through. |
| `([A-Z][A-Za-z]+)` | Group 1, the type: a capital letter, then letters. `Patient`, `MedicationRequest`. |
| `\/` | A literal `/`. |
| `([A-Za-z0-9\-.]{1,64})` | Group 2, the id: FHIR's id rule, 1–64 letters, digits, `-` or `.`. Our UUIDs fit. |

**Why return `undefined` and not throw?** The helper doesn't know *who* gave it the string. If a client sent `"subject": { "reference": "bad" }`, the right answer is a **400 with an OperationOutcome**. If it came from our own database, it's a bug. The caller knows which, so the caller decides. `undefined` forces that decision: TypeScript won't let you use `.id` without checking first.

**Why `type: string` and not `ResourceType`?** At runtime the regex can't tell whether `"Foo"` is a real resource type. Typing the result as `ResourceType` would make TypeScript believe something we never checked. (Lesson 07: types are compile-time only.) Callers pass `expectedType` when they know what they need, e.g. `parseReference(ref, 'Patient')`.

**Out of scope on purpose:** absolute references (`http://other-server/fhir/Patient/1`), contained references (`#med1`), versioned references (`Patient/1/_history/2`). All return `undefined`. FHIR_GUIDE: don't build a full FHIR server.

## 4. Tests

| File | Cases |
|---|---|
| [`meta.spec.ts`](../../apps/api/src/fhir/common/meta.spec.ts) | number → string, Date → ISO; a `+06:00` time comes out in UTC |
| [`bundle.spec.ts`](../../apps/api/src/fhir/common/bundle.spec.ts) | full shape with one entry; `next` link + `total` larger than the page; empty result; trailing slash; missing id throws |
| [`reference.spec.ts`](../../apps/api/src/fhir/common/reference.spec.ts) | happy path; expected type matches / doesn't; 9 bad inputs via `it.each` |

No `Test.createTestingModule`, no fakes: pure functions are the easiest code to test. Call it, check the result.

## 5. What we verified

Unit tests 33/33 ✅ (19 new) · e2e 2/2 ✅ · `tsc --noEmit` ✅ · lint ✅ · `format:check` ✅ (after `prettier --write` wrapped 3 long lines) · build ✅

> **Revision: generics with a constraint.** `function f<T extends Resource>(items: T[]): Bundle<T>` means "T can be any type, as long as it's a Resource". TypeScript usually works out T from the argument (`buildBundle(patients, ...)` → `T = Patient`). For an empty array it can't, so the test writes `buildBundle<Patient>([], ...)`.

> **Revision: regex capture groups and `exec`.** `regex.exec(str)` returns `null` (no match) or an array: `[fullMatch, group1, group2]`. Parentheses in the regex make the groups.

> **Revision: destructuring with a hole.** `const [, type, id] = match;` skips index 0 (the full match) and names the next two. Same as `const type = match[1]; const id = match[2];`.

> **Revision: `it.each`.** Runs one test per row: `it.each([[label, input], ...])('returns undefined for %s', (label, input) => ...)`. `%s` is replaced by the first value, so each case gets its own name in the output.

## Gotchas

- **`total` is all matches, not `entry.length`.** On page 2 of 45 results, `entry` has 20 items and `total` is 45.
- **Forgot `^` and `$` in a regex?** It matches anywhere in the string. Always anchor validation regexes.
- **Don't make every helper a provider.** No dependencies = plain function.
- **`fullUrl` needs the server's address.** Helpers stay pure; the controller passes `baseUrl`.

## Exercise

1. **Read a real Bundle.** Open the JSON example on https://hl7.org/fhir/R4/bundle-example.html. Find `total`, the `next` link and `search.mode`. What extra fields does it have that we don't build?
2. **Add a test first.** Write a failing test: `parseReference('Patient/abc.def-1')` should succeed. Run `npm run test -- reference`. Does it already pass? Why?
3. **Break the anchors.** Remove the `$` from `RELATIVE_REFERENCE`. Which tests fail? Put it back.
4. **Design question.** Where should `baseUrl` come from: the incoming request (`req.protocol` + `req.host`), or a `PUBLIC_BASE_URL` env variable? Write down one pro and one con of each. (We'll decide when we write `GET /fhir/Patient`.)

## Check yourself

1. What are a `searchset` Bundle's main fields, and what does each mean?
2. On page 3 of a search with 45 matches and `_count=20`, what are `total`, `entry.length`, and is there a `next` link?
3. Why is `fullUrl` absolute, and why does `buildBundle` take `baseUrl` instead of knowing it?
4. When should code be a Nest provider, and when a plain function?
5. Why does `parseReference` return `undefined` instead of throwing? Who turns it into a 400?
6. Why is the result's `type` a `string` and not `ResourceType`?
7. What do `^` and `$` do in a regex, and what bug do they prevent here?
8. Why does `buildBundle` throw on a missing id, while `parseReference` doesn't throw on bad input?
