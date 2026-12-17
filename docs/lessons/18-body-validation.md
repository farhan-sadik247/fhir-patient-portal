# Lesson 18: Body validation with Zod schemas

**Date:** 2026-12-17
**Roadmap step:** Body validation for `POST`/`PUT /fhir/Patient` (Phase 1 "Learn": DTOs, `ValidationPipe`)
**Files:** [`src/fhir/patient/patient.schema.ts`](../../apps/api/src/fhir/patient/patient.schema.ts) · [`patient.schema.spec.ts`](../../apps/api/src/fhir/patient/patient.schema.spec.ts) · [`src/app.module.ts`](../../apps/api/src/app.module.ts) · [`patient.controller.ts`](../../apps/api/src/fhir/patient/patient.controller.ts) · [`patient.examples.ts`](../../apps/api/src/fhir/patient/patient.examples.ts) · [`test/patient.e2e-spec.ts`](../../apps/api/test/patient.e2e-spec.ts) · [ADR-012](../DECISIONS.md)
**Docs:** https://docs.nestjs.com/pipes#schema-based-validation · https://docs.nestjs.com/techniques/validation · https://zod.dev/api#objects · https://standardschema.dev · https://hl7.org/fhir/R4/datatypes.html#date · https://hl7.org/fhir/R4/patient.html

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Validation pipe** | A pipe that checks a whole argument (usually the body) against a description of its shape, and throws 400 if it doesn't fit. | Reactive form `Validators`, but enforced on the server |
| **DTO** (Data Transfer Object) | A class that describes a request body. In classic Nest, decorated with `class-validator` (`@IsString()`). | A typed form model |
| **Schema** | A runtime value that describes a shape and can check data against it. Zod's `z.object({...})`. | A `FormGroup` definition |
| **Standard Schema** | A small shared interface (`~standard.validate`) that Zod, Valibot and ArkType all implement, so tools like Nest can accept any of them. | (none; like `ControlValueAccessor`: one interface, many libraries) |
| **`StandardSchemaValidationPipe`** | Nest 12's built-in pipe: validates any argument declared with `{ schema }`. | (none) |
| **`APP_PIPE`** | Token to register a pipe globally as a provider, like `APP_FILTER` (Lesson 09). | `HTTP_INTERCEPTORS` multi-provider |
| **`z.looseObject`** | A Zod object that **keeps** keys it doesn't know. Plain `z.object` drops them. | (none) |
| **`refine`** | A custom rule on a Zod value, for checks the built-in types can't express. | A custom `ValidatorFn` |
| **Type assertion (compile-time)** | A type that fails to compile unless a condition holds: `AssertTrue<A extends B ? true : false>`. | (none) |

## 2. Where validation happens

```
POST /fhir/Patient  { "resourceType": "Patient", "gender": "banana", ... }
  │
  ▼ middleware            body parsed from application/fhir+json         (Lesson 14)
  ▼ pipes                 StandardSchemaValidationPipe + patientSchema    ← this lesson
  │    ├─ problems?  → BadRequestException(['gender: Invalid option...', ...])
  │    │                 → FhirExceptionFilter → OperationOutcome, one issue each   (Lesson 09)
  │    └─ ok         → the checked value
  ▼ controller.create(body)   body really is a valid Patient now
```

Before this lesson, `@Body() body: unknown` plus `assertPatient()` only checked `resourceType`. `{ "resourceType": "Patient", "gender": "banana" }` was stored. Types are compile-time only (Lessons 14 and 17), so something has to check at **runtime**.

## 3. Two ways to do it in Nest

**A. DTO classes + `class-validator` + `ValidationPipe`** (what most tutorials show):

```ts
class HumanNameDto {
  @IsOptional() @IsString() family?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) given?: string[];
}
class CreatePatientDto {
  @Equals('Patient') resourceType!: 'Patient';
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => HumanNameDto)
  name!: HumanNameDto[];
  @IsIn(['male', 'female', 'other', 'unknown']) gender!: string;
}
// main.ts: app.useGlobalPipes(new ValidationPipe({ whitelist: true }))
```

DTOs are **classes** because decorators and classes survive compilation; interfaces don't.

**B. A Zod schema + `StandardSchemaValidationPipe`** (what we did, [ADR-012](../DECISIONS.md)):

```ts
@Body({ schema: patientSchema }) body: FhirPatient
```

Why B for FHIR:

- **Nested types.** FHIR has a data type for everything (`HumanName`, `ContactPoint`, `Address`...). With A, each one needs a class that copies fhirtypes. With B it's `z.array(z.looseObject({...}))`.
- **Open JSON.** A FHIR client may send fields we don't check (`address`, `extension`). `whitelist: true` in A would **strip** them, and the client would lose data without being told. `z.looseObject` keeps them.
- **Nothing new.** We already use Zod 4 for env validation (ADR-010). No `class-validator`/`class-transformer`.

A is still worth knowing: it's what most Nest codebases and interview questions use.

## 4. Code walkthrough

### The schema

```ts
export const patientSchema = z.looseObject({
  resourceType: z.literal('Patient', { error: 'must be "Patient"' }),
  id: z.string().optional(),
  meta: z.looseObject({}).optional(),
  active: z.boolean().optional(),
  name: z.array(humanName).min(1, { error: 'needs at least one name' }),
  telecom: z.array(contactPoint).optional(),
  gender: z.enum(GENDERS),
  birthDate: fhirDate,
});
```

It follows the rules in `FHIR_GUIDE.md`: required on create are `name`, `gender` and `birthDate`. PUT is a full replace (Lesson 13), so the same rules apply there.

- `GENDERS` is reused from the search parser (Lesson 15), so both sides use the same code list.
- `id` and `meta` are allowed. The controller needs `id` on PUT; the service ignores both on create.

`humanName` needs a rule Zod can't express with types alone, "family **or** given":

```ts
const humanName = z
  .looseObject({ use: z.enum(NAME_USES).optional(), family: fhirString.optional(), given: z.array(fhirString).optional() })
  .refine((name) => name.family || (name.given?.length ?? 0) > 0, {
    error: 'needs a family or a given name',
  });
```

`fhirDate` reuses `parsePartialDate()` from Lesson 15, which already rejects `1990-02-30` and `2023-02-29`. One date rule for search and for storage.

`fhirString` trims and rejects empty strings, because FHIR strings can't be empty. Note that the pipe returns the **parsed** value, so `" Rahim "` is stored as `"Rahim"`.

### Keeping schema and fhirtypes in step

```ts
export type PatientInput = z.infer<typeof patientSchema>;
type AssertTrue<T extends true> = T;
export type PatientInputIsFhir = AssertTrue<PatientInput extends FhirPatient ? true : false>;
```

If someone adds `'banana'` to the gender enum, `PatientInput` no longer fits `FhirPatient`. The condition becomes `false`, and `false` doesn't satisfy `extends true`, so **the build fails**. I tried it: `Type 'false' does not satisfy the constraint 'true'`. The schema can't drift into something that isn't FHIR.

### The global pipe

```ts
// app.module.ts
{ provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
```

The pipe runs on every argument of every route, but it only acts when the argument has a `schema`. `@Query()` and `@Param('id', ParseUUIDPipe)` have none, so they pass through untouched. It's registered in `AppModule` (not `app.useGlobalPipes` in `main.ts`) for the same reason as the filter: e2e tests build the app from `AppModule`, so they get it too.

On failure, the pipe throws `BadRequestException` with an **array** of messages, each `"path: message"`:

```
name.0: needs a family or a given name
gender: Invalid option: expected one of "male"|"female"|"other"|"unknown"
birthDate: must be a real date as YYYY, YYYY-MM or YYYY-MM-DD
```

`FhirExceptionFilter` already turned message arrays into one `issue` each (Lesson 09 planned for `ValidationPipe`), so the client gets all three problems in one response.

### The controller got smaller

```ts
@Post()
async create(@Body({ schema: patientSchema }) body: FhirPatient, ...) {
  const patient = await this.patientService.create(body);
```

`assertPatient()` is gone. The PUT "body id must match the URL id" rule stays in the controller, because a body schema can't see the URL.

## 5. Tests

- `patient.schema.spec.ts` (25 tests): plain `safeParse`, no Nest. Valid patients and partial dates pass. Unknown fields are kept. Each broken rule gives an issue at the expected **path**. Several problems are all reported at once.
- `patient.controller.spec.ts`: the "rejects a non-Patient body" tests were removed. The controller no longer does that; the pipe does, before the controller runs.
- `patient.e2e-spec.ts` (+3): a 400 lists every problem as its own issue and saves nothing; `address` survives the round trip; an invalid PUT body is rejected before the id check. Old PUT tests now send full bodies, and the `Zz%Test` seed got a birth date.

## Try it yourself

```bash
curl.exe -i -X POST http://localhost:3001/fhir/Patient -H "Content-Type: application/fhir+json" -d "{\"resourceType\":\"Patient\",\"gender\":\"banana\",\"birthDate\":\"1990-02-30\"}"
```

Read the OperationOutcome: three issues. Then fix them one at a time until you get a 201. You can also do it from Swagger UI at `/docs`.

## Gotchas

- **`z.object` drops unknown keys without telling you.** For FHIR, use `z.looseObject` (on nested objects too).
- **The pipe needs `{ schema }`.** `@Body() body: FhirPatient` with no schema is **not** validated. The type annotation alone does nothing at runtime.
- **Zod 4 syntax:** `{ error: '...' }` (Zod 3 used `{ message }`), `z.looseObject` (Zod 3: `.passthrough()`). Tutorials are often Zod 3.
- **The pipe returns the parsed value** (`transform: true` by default), so trimming happens. Fine here; remember it if a schema ever changes data more.
- **Tests that send partial bodies break** when validation arrives. That's expected; the bodies were never valid FHIR for us.

## Exercise

1. Change `humanName` from `z.looseObject` to `z.object`. Which test fails, and what would a real client have lost?
2. Make `birthDate` reject dates in the future. Where does the check go, and how do you test it without the test breaking next year?
3. Write `CreatePatientDto` (option A) for `name` and `gender` only, on paper. Count the lines and compare.
4. Remove `{ schema: patientSchema }` from `create`. Which tests fail? (Unit, e2e, or both? Why?)
5. Add `'banana'` to the gender enum and run `npx tsc --noEmit`. Read the error.

## Check yourself

1. What does a pipe do, and when does it run compared to the controller?
2. Why does validation need a runtime value (a class or a schema), and not just an interface?
3. What's the difference between `z.object` and `z.looseObject`, and why does it matter for FHIR?
4. Why is the pipe registered with `APP_PIPE` and not in `main.ts`?
5. How does one invalid body become an OperationOutcome with three issues?
6. Why does the "id must match the URL" rule stay in the controller?
7. How does `AssertTrue<PatientInput extends FhirPatient ? true : false>` stop the schema from drifting?
8. When would you pick `class-validator` DTOs instead?
