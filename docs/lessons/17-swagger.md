# Lesson 17: Swagger / OpenAPI docs at `/docs`

**Date:** 2026-12-17
**Roadmap step:** Swagger set up at `/docs` (last Phase 1 item)
**Files:** [`src/swagger.ts`](../../apps/api/src/swagger.ts) · [`src/main.ts`](../../apps/api/src/main.ts) · [`src/fhir/patient/patient.examples.ts`](../../apps/api/src/fhir/patient/patient.examples.ts) · [`patient.controller.ts`](../../apps/api/src/fhir/patient/patient.controller.ts) · [`src/health/health.controller.ts`](../../apps/api/src/health/health.controller.ts) · [`test/swagger.e2e-spec.ts`](../../apps/api/test/swagger.e2e-spec.ts)
**Docs:** https://docs.nestjs.com/openapi/introduction · https://docs.nestjs.com/openapi/operations · https://docs.nestjs.com/openapi/types-and-parameters · https://spec.openapis.org/oas/v3.0.3 · https://hl7.org/fhir/R4/http.html

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **OpenAPI** | A standard JSON/YAML format that describes an HTTP API: paths, parameters, bodies, responses, media types. | The input to OpenAPI code generators (e.g. `openapi-generator` for an Angular `HttpClient` service) |
| **Swagger UI** | A web page that reads an OpenAPI document and lets you browse and call the endpoints. | Storybook, but for HTTP endpoints |
| **`DocumentBuilder`** | Builds the top of the OpenAPI document: title, description, version. | (none) |
| **`SwaggerModule`** | `createDocument()` scans controllers and builds the OpenAPI JSON; `setup()` serves the UI and the JSON. | (none) |
| **`@Api*` decorators** | Metadata for Swagger only (`@ApiTags`, `@ApiOperation`, `@ApiQuery`, `@ApiParam`, `@ApiBody`, `@ApiResponse`). They change nothing at runtime. | JSDoc for an API, but read by a tool |
| **Media type** | The `Content-Type` of a body. OpenAPI lists bodies per media type (`application/fhir+json`). | The `Content-Type` header |
| **Type erasure** | TypeScript types and interfaces are removed when compiling to JavaScript. At runtime, nothing is left to inspect. | Why Angular DI needs an `InjectionToken` for an interface |

## 2. How Swagger sees your code

```
main.ts
  └─ setupSwagger(app)
       ├─ DocumentBuilder → { title, description, version }
       ├─ SwaggerModule.createDocument(app, config)
       │     reads route metadata on every controller:
       │       @Controller('fhir/Patient') + @Get(':id')   → path GET /fhir/Patient/{id}
       │       @Param('id', ...)                            → path parameter "id"
       │       @ApiQuery / @ApiBody / @ApiResponse          → what we add by hand
       └─ SwaggerModule.setup('docs', app, document)
             GET /docs       → Swagger UI (HTML)
             GET /docs-json  → the OpenAPI document
```

Nest already stores route metadata for `@Get`, `@Param` and so on (that's how routing works). Swagger reads the **same metadata**. That's why paths and path params show up without any work.

What it **can't** see is the shape of `FhirPatient`. That's an `interface` from `@medplum/fhirtypes`, and interfaces are erased at compile time. In `dist/`, `@Body() body: unknown` and `@Body() body: FhirPatient` compile to the same JavaScript. Swagger can only document what exists at runtime: classes, decorators, and the values you pass to them.

So we describe bodies with **examples**: `schema: { type: 'object' }` ("some JSON object") plus a real example Patient.

## 3. Code walkthrough

### `swagger.ts`: one function, used twice

```ts
export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('FHIR Patient Portal API')
    .setDescription('FHIR R4 endpoints live under `/fhir` ...')
    .setVersion('0.1.0')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup(SWAGGER_PATH, app, document);
}
```

It's a function, not inline in `main.ts`, because e2e tests never run `main.ts`. They build the app from `AppModule`. With a shared function, the test checks **the same setup** production uses.

`createDocument` must run **after** `NestFactory.create` (it needs the controllers) and **before** `app.listen`.

### Why `/docs` and not `/fhir/docs`

The `FhirExceptionFilter` and `FhirContentTypeInterceptor` (Lessons 09–10) act on every path under `/fhir`. If Swagger lived there, its HTML would get the `application/fhir+json` content type, and its errors would become OperationOutcomes. The e2e test checks that `/docs` comes back as `text/html`.

### `patient.examples.ts`: examples the compiler checks

```ts
export const patientCreateExample: FhirPatient = {
  resourceType: 'Patient',
  name: [{ use: 'official', family: 'Rahman', given: ['Ayesha'] }],
  gender: 'female',
  birthDate: '1992-03-14',
};
```

The examples are typed with `fhirtypes`. If you write `gender: 'f'`, TypeScript refuses, so the docs can't show invalid FHIR. (It already caught one mistake: an OperationOutcome `code` typed as `string` instead of one of FHIR's issue codes.)

Each example copies a real response shape: the same `fullUrl`, the same `search.mode: 'match'`, the same 404 text as `PatientService`.

`fhirJson(example)` is a small helper. It produces the OpenAPI `content` object for one media type:

```ts
{ 'application/fhir+json': { schema: { type: 'object' }, example } }
```

### The controller decorators

```ts
@ApiTags('Patient')                                        // group in the UI
@ApiConsumes('application/fhir+json', 'application/json')  // request body types
@ApiProduces('application/fhir+json')                      // response type
@ApiResponse({ status: 400, content: fhirJson(badRequestExample) })  // every route can 400
@Controller('fhir/Patient')
export class PatientController {
```

A decorator on the **class** applies to every route, just like a class-level guard. Every Patient route can return 400 (bad body, bad UUID, or bad search value), so the 400 response is declared once.

Per route:

- `@ApiOperation({ summary, description })`: the one-line title and longer text.
- `@ApiParam({ name: 'id', format: 'uuid' })`: tells clients it's a UUID (`ParseUUIDPipe` enforces it).
- `@ApiQuery(...)` once per search parameter. `@Query()` with no name means "the whole query object", so Swagger can't guess the names. We list them, with the rules from Lesson 15 in the descriptions.
- `@ApiBody({ schema: { type: 'object' }, examples: {...} })` on POST and PUT.
- `@ApiResponse({ status, content: fhirJson(...) })` for 200/201/404.

The decorators sit next to the code they describe. When you change a route, the docs are right there.

### Why not the Swagger CLI plugin?

Nest has a CLI plugin that reads your **DTO classes** at build time and writes the `@ApiProperty` decorators for you. We have no DTO classes (FHIR types are interfaces), and the plugin is build-time magic that CLAUDE.md asks us to avoid. Hand-written decorators are longer, but you can read exactly what Swagger gets.

## 4. Tests

`test/swagger.e2e-spec.ts` (3 tests):

1. `GET /docs` is 200 `text/html`: Swagger UI is served and the FHIR interceptor left it alone.
2. `GET /docs-json` lists `/fhir/Patient`, `/fhir/Patient/{id}` and `/api/health`.
3. The search operation lists all 8 parameters, and its 200 example is a `Bundle` under `application/fhir+json`.

There are no unit tests: decorators are metadata, and the e2e test checks the output that matters (the OpenAPI JSON).

## Try it yourself

```bash
npm run start:dev
```

1. Open http://localhost:3001/docs. Expand **Patient → POST /fhir/Patient**, click **Try it out**, then **Execute**. It really creates a patient (in your dev database).
2. Copy the new id into **GET /fhir/Patient/{id}**. Then try `xyz` as the id and read the OperationOutcome.
3. Open http://localhost:3001/docs-json. Find your `birthdate` description in the raw JSON.
4. Paste the `/docs-json` URL into https://editor.swagger.io (File → Import URL won't reach localhost, so copy-paste the JSON) and look at the warnings.

## Gotchas

- **Interfaces don't show up in Swagger.** Types are compile-time only. Use examples, or classes (DTOs) with `@ApiProperty`.
- **`@Query()` with no name** gives Swagger nothing. Add an `@ApiQuery` per parameter.
- **Swagger decorators don't validate anything.** `@ApiQuery({ type: Number })` doesn't turn `_count` into a number or reject `abc`. Our parser still does that.
- **Docs can drift.** If you add a search param and forget the `@ApiQuery`, nothing fails. The e2e test checks the current list; extend it when you add one.
- **`/docs` is public and always on.** Fine for a portfolio project. In Phase 7 we may hide it behind an env flag. In Phase 2, the global `JwtAuthGuard` doesn't apply to it, because Swagger UI is served by Express directly, not by a Nest controller.
- **npm 11 skipped `@scarf/scarf`'s install script** (a usage-tracking package pulled in by `swagger-ui-dist`). That's good; leave it unapproved.

## Exercise

1. Remove the class-level `@ApiResponse({ status: 400, ... })`. Which e2e test fails? (Trick question: none. Why? What would you add to the test to catch it?)
2. Add `@ApiExcludeController()` to `AppController` so the `GET /` "Hello World" route disappears from `/docs`.
3. Change `gender: 'female'` to `gender: 'f'` in `patient.examples.ts`. What does `npx tsc --noEmit` say?
4. Stop Postgres (`docker compose stop postgres`) while the API is running, then call `/api/health` from **Try it out**. Does the real 503 response match the documented example? Start Postgres again afterwards.

## Check yourself

1. What's the difference between OpenAPI and Swagger UI?
2. Why can Swagger see `@Param('id')` without extra work, but not the shape of `FhirPatient`?
3. Why is `setupSwagger` a function instead of three lines in `main.ts`?
4. What would go wrong if the docs lived at `/fhir/docs`?
5. Why do we type the examples as `FhirPatient` instead of plain objects?
6. Does `@ApiQuery({ type: Number })` make Nest convert `_count` to a number? What does?
7. What does the Nest Swagger CLI plugin do, and why don't we use it here?
