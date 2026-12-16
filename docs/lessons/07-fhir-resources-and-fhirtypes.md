# Lesson 07: FHIR resources and `@medplum/fhirtypes`

**Date:** 2026-12-16
**Roadmap step:** `@medplum/fhirtypes` installed (first step of Phase 1)
**Files:** [`package.json`](../../apps/api/package.json) (devDependencies) · [FHIR_GUIDE.md](../FHIR_GUIDE.md) · [ADR-004](../DECISIONS.md)
**Docs:** https://hl7.org/fhir/R4/resource.html · https://hl7.org/fhir/R4/patient.html · https://hl7.org/fhir/R4/datatypes.html · https://www.typescriptlang.org/docs/handbook/modules/reference.html#type-only-imports-and-exports

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **FHIR** | "Fast Healthcare Interoperability Resources". A standard (by HL7) for health data as JSON over REST. **R4** is the version almost everyone uses. | (none) |
| **Resource** | One standard record type: `Patient`, `Appointment`, `Observation`... ~145 in R4; we use 6. | A typed API model, like `interface Hero` |
| **`resourceType`** | The field that says which resource a JSON object is: `"resourceType": "Patient"`. Always present. | A discriminator field in a union type |
| **`id`** | Server-assigned identifier. Ours are UUIDs. | Same idea as a database primary key |
| **`meta`** | Server-managed info: `versionId` (`"1"`, `"2"`, ...) and `lastUpdated` (ISO time). The client never sets these. | (none) |
| **Data type** | A reusable building block *inside* resources: `HumanName`, `ContactPoint`, `Address`, `Reference`, `CodeableConcept`. Not stored on its own. | A nested interface |
| **Cardinality** | How many of a field are allowed, written `0..1`, `0..*`, `1..1`. `0..*` becomes an **array** in JSON, even with one item. | (none) |
| **Code set (value set)** | A fixed list of allowed strings, e.g. `gender`: `male \| female \| other \| unknown`. | A string literal union |
| **Types-only package** | An npm package with only `.d.ts` files and no JavaScript. `@medplum/fhirtypes` has `"main": ""`. | `@types/node` |
| **`import type`** | A TypeScript import that is **always deleted** at compile time. Safe for packages with no runtime code. | Same TypeScript |
| **devDependency** | A package needed to build or test, but not to run the compiled app. `npm install -D`. | Same npm |

## 2. What a FHIR resource looks like

Our `Patient` shape, from [FHIR_GUIDE.md](../FHIR_GUIDE.md#1-patient):

```json
{
  "resourceType": "Patient",
  "id": "7b1c2d3e-...",
  "meta": { "versionId": "1", "lastUpdated": "2026-12-14T10:00:00Z" },
  "active": true,
  "name": [{ "use": "official", "family": "Hossain", "given": ["Rahim"] }],
  "telecom": [
    { "system": "phone", "value": "+8801700000000", "use": "mobile" },
    { "system": "email", "value": "rahim@example.com" }
  ],
  "gender": "male",
  "birthDate": "1990-05-20",
  "address": [{ "city": "Dhaka", "country": "BD" }]
}
```

| Field | FHIR type | Cardinality | Notes |
|---|---|---|---|
| `resourceType` | (fixed) | 1..1 | Always `"Patient"`. On create we check it matches the URL. |
| `id` | `id` | 0..1 | Set by **our server**. We ignore any `id` the client sends on create. |
| `meta` | `Meta` | 0..1 | Set by **our server** (`versionId`, `lastUpdated`). Next lesson: `buildMeta()`. |
| `active` | `boolean` | 0..1 | Is this record in use? |
| `name` | `HumanName` | **0..\*** → array | A person can have several names (official, nickname, maiden). |
| `name[].given` | `string` | **0..\*** → array | First and middle names: `["Rahim", "Uddin"]`. |
| `name[].family` | `string` | 0..1 | Surname: a single string. |
| `telecom` | `ContactPoint` | 0..\* | Phone, email... `system` says which. |
| `gender` | `code` | 0..1 | Only `male \| female \| other \| unknown`. This is *administrative* gender. |
| `birthDate` | `date` | 0..1 | `YYYY-MM-DD`, also `YYYY` or `YYYY-MM` are valid in FHIR. A **string** in JSON. |
| `address` | `Address` | 0..\* | |

Three things that surprise everyone at first:
1. **Arrays everywhere.** `name` and `given` are arrays even when there's one value. `0..*` in the spec always means array.
2. **Almost everything is optional** in the base spec (`0..1`). *Our* rules make `name`, `gender` and `birthDate` required on create. Each project adds its own rules on top of the spec (FHIR calls this a "profile").
3. **Dates are strings.** JSON has no date type. `birthDate` stays `"1990-05-20"`, not a JS `Date`.

The spec page for every resource has the same layout. Open https://hl7.org/fhir/R4/patient.html and find the **Structure** tab: it lists each field with its cardinality and type, exactly like the table above.

## 3. Why a types package, and what's inside

Without types, every resource is `any`, and a typo like `birthdate` (lower-case d) silently produces invalid FHIR. `@medplum/fhirtypes` gives one TypeScript interface per resource and data type, generated from the official spec. The real file `node_modules/@medplum/fhirtypes/dist/Patient.d.ts`:

```ts
export interface Patient {
  readonly resourceType: 'Patient';
  id?: string;
  meta?: Meta;
  name?: HumanName[];
  telecom?: ContactPoint[];
  gender?: 'male' | 'female' | 'other' | 'unknown';
  birthDate?: string;
  // ...and every other R4 Patient field, each with the spec's description as a comment
}
```

Map it back to the spec:

| Spec | TypeScript |
|---|---|
| `0..1` (optional) | `?` |
| `0..*` | `HumanName[]` (array) |
| code set | `'male' \| 'female' \| ...` (literal union) |
| fixed type name | `readonly resourceType: 'Patient'` |

Hover over any field in VS Code and you get the spec's description, so you can read the spec without leaving the editor.

> **Watch out: Medplum-only types.** The package also contains types for Medplum's own server: `AccessPolicy`, `Bot`, `Project`, `ProjectMembership`, `ClientApplication`, `Login`, `UserConfiguration`... These are **not FHIR R4**. Ignore them. Check: if it isn't on https://hl7.org/fhir/R4/resourcelist.html, it's Medplum's.

## 4. `import type`, and why it matters here

```ts
import type { Patient } from '@medplum/fhirtypes';   // ✅ always erased
import { Patient } from '@medplum/fhirtypes';        // ⚠️ risky with this package
```

`@medplum/fhirtypes` has `"types": "dist/index.d.ts"` and `"main": ""`. There's **no JavaScript** to load. TypeScript usually removes imports that are only used as types, but not in every setup (e.g. with `verbatimModuleSyntax`, or when a build tool compiles files one by one). If the import survives into `dist/`, Node tries to load the package and crashes at startup. `import type` removes the doubt: it's guaranteed to disappear.

It also tells the reader "this is just a shape, nothing runs here."

## 5. devDependency, not dependency

```bash
npx npm@11 install -D @medplum/fhirtypes    # -D = --save-dev
```

| | `dependencies` | `devDependencies` |
|---|---|---|
| Needed when | the compiled app **runs** (`node dist/main`) | **building or testing** (`tsc`, Vitest, oxlint) |
| Examples here | `@nestjs/core`, `@prisma/client`, `zod` | `typescript`, `vitest`, `@types/node`, **`@medplum/fhirtypes`** |

Types disappear during compilation, so nothing in `dist/` needs them. It's the same reason `@types/*` packages are dev dependencies. The Docker build stage in Phase 7 installs dev dependencies to compile, then the final image only gets `dependencies`.

Version: `^5.2.20`, latest stable, Apache-2.0, zero dependencies of its own. (Unlike Prisma, `latest` here isn't a release candidate, so a normal `^` range is fine.) It requires Node `^22.18 || >=24.2`; we're on 22.24.

## 6. What we verified

A throwaway file (in a scratch folder, not committed), type-checked with the project's `tsconfig.json`:

```ts
import type { Patient } from '@medplum/fhirtypes';

export const good: Patient = {
  resourceType: 'Patient',
  name: [{ family: 'Rahman', given: ['Ayesha'] }],
  gender: 'female',
  birthDate: '1990-04-12',
};                                     // ✅ compiles

export const bad: Patient = {
  resourceType: 'Patient',
  name: { family: 'Rahman' },          // ❌ 'family' does not exist in type 'HumanName[]'
  gender: 'F',                         // ❌ '"F"' is not assignable to '"female" | "male" | ...'
  birthdate: '1990-04-12',             // ❌ (only after fixing the two above) Did you mean 'birthDate'?
};
```

Then: lint ✅ · `format:check` ✅ · unit 14/14 ✅ · e2e 2/2 ✅ · build ✅. No app code changed in this step.

> **Revision: excess property checks.** TypeScript complains about unknown fields (`birthdate`) only in **object literals** assigned directly to a type. It also reports them *only after* the other errors in that object are fixed. So when you fix errors, new ones can appear. That's normal, not a new bug.

> **Revision: literal union types.** `'male' | 'female' | 'other' | 'unknown'` is a type whose only allowed values are those four strings. TypeScript checks it at compile time; at runtime it's just a string. That's why we'll still **validate** incoming JSON (DTOs, later). Types don't protect you from what a client sends over HTTP.

> **Revision: `readonly`.** `readonly resourceType` means you can set it when you create the object but not reassign it afterwards. A `Patient` can't turn into an `Observation`.

## Gotchas

- **Types are compile-time only.** A request body typed as `Patient` in a controller is still whatever the client sent. Validation comes with DTOs and `ValidationPipe` later in this phase.
- **npm 10 crashes on this project:** keep using `npx npm@11 install ...`. npm 11 prints an `install-scripts ... allowScripts` warning about Prisma's packages; it's about Prisma's own scripts, already installed, and can be ignored for now.
- **`given` is an array, `family` is a string.** The most common FHIR mistake.
- **Don't use Medplum-only types** (`Project`, `Bot`, `AccessPolicy`...).

## Exercise

1. **Explore.** Open `node_modules/@medplum/fhirtypes/dist/Patient.d.ts`. Find `contact`, `deceasedBoolean` and `deceasedDateTime`. Why does FHIR have two `deceased...` fields? (Hint: search "choice type" or `[x]` on the R4 Patient page.)
2. **Write a Practitioner.** In a scratch `.ts` file inside `src/` (delete it after), write a `Practitioner` for a fake doctor using the shape in [FHIR_GUIDE.md](../FHIR_GUIDE.md#2-practitioner). Run `npx tsc --noEmit -p tsconfig.json`. Make a deliberate mistake and read the error.
3. **Spec vs type.** Pick one field from the Structure tab on https://hl7.org/fhir/R4/appointment.html, e.g. `participant`. Check its cardinality in the spec, then find it in `Appointment.d.ts`. Does `0..*` / `1..*` match an array?
4. **Find the fakes.** List 3 types in `node_modules/@medplum/fhirtypes/dist/` that aren't on the R4 resource list.

## Check yourself

1. What three fields does every FHIR resource we return have, and who sets each one?
2. What's the difference between a resource and a data type? Give an example of each.
3. What does `0..*` mean, and how does it look in JSON and in TypeScript?
4. Why is `name` an array, and why is `given` an array but `family` isn't?
5. Why do we use `import type` with this package specifically?
6. Why is `@medplum/fhirtypes` a devDependency? What would break if a runtime package were a devDependency instead?
7. A client POSTs `{ "resourceType": "Patient", "gender": "F" }` to a controller whose body is typed `Patient`. Does TypeScript stop it? What will?
8. How do you tell a real FHIR R4 type from a Medplum-only type?
