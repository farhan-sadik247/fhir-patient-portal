# Lesson 14: `PatientController`: the first real FHIR endpoints

**Date:** 2026-12-16
**Roadmap step:** `POST /fhir/Patient`, `GET /fhir/Patient/:id`, `PUT /fhir/Patient/:id` (part 2 of 2; part 1 was the service, Lesson 13)
**Files:** [`src/fhir/patient/patient.controller.ts`](../../apps/api/src/fhir/patient/patient.controller.ts) · [`patient.controller.spec.ts`](../../apps/api/src/fhir/patient/patient.controller.spec.ts) · [`test/patient.e2e-spec.ts`](../../apps/api/test/patient.e2e-spec.ts) · [`app.module.ts`](../../apps/api/src/app.module.ts) · [`config/env.schema.ts`](../../apps/api/src/config/env.schema.ts)
**Docs:** https://docs.nestjs.com/pipes · https://docs.nestjs.com/controllers · https://docs.nestjs.com/middleware · https://hl7.org/fhir/R4/http.html#create · https://hl7.org/fhir/R4/http.html#update

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Pipe** | Runs before the handler, on one argument. **Transforms** it (`"5"` → `5`) or **validates** it (throws → 400). | A route guard/resolver checking `:id` (not template pipes like `\| date`) |
| **`ParseUUIDPipe`** | Built-in pipe: the value must be a UUID, else `BadRequestException`. | (none) |
| **`@Param('id')` / `@Body()`** | Parameter decorators: take a value out of the request and pass it to the method. | `ActivatedRoute.params` / `await req.json()` in a Next.js route handler |
| **`@Res({ passthrough: true })`** | Gives you the Express response to set headers, while Nest still sends your return value. | `NextResponse.json(body, { headers })` |
| **Middleware** | Runs on the raw request **before** guards, pipes and handlers (body parsing, logging, CORS). | Next.js `middleware.ts`; Angular `HttpInterceptor` (client side) |
| **Body parser** | Middleware that turns the raw request bytes into `req.body`. | (built in to Next.js route handlers) |
| **`Location` header** | Where the newly created thing lives. FHIR: `[base]/Patient/[id]/_history/[vid]`. | (none) |
| **`_history/[vid]`** | FHIR URL of one specific version of a resource ("vread"). | (none) |

## 2. The request lifecycle, now with all the pieces

```
request
  │
  ▼  Middleware        json({ type: 'application/fhir+json' })   → req.body       (this lesson)
  ▼  Guards            (Phase 2: JwtAuthGuard, RolesGuard)
  ▼  Interceptors      FhirContentTypeInterceptor (before part)                    (Lesson 10)
  ▼  Pipes             ParseUUIDPipe on :id                                         (this lesson)
  ▼  Controller        PatientController → PatientService → Prisma                 (this + 13)
  ▼  Interceptors      FhirContentTypeInterceptor (after: application/fhir+json)
  │
  ✗ any error anywhere above → FhirExceptionFilter → OperationOutcome              (Lesson 09)
```

Every box we built in Lessons 09–13 is now used by a real endpoint.

## 3. Code walkthrough

### The routes

```ts
@Controller('fhir/Patient')
export class PatientController {
  @Post()          create(...)    // POST /fhir/Patient
  @Get(':id')      findById(...)  // GET  /fhir/Patient/:id
  @Put(':id')      update(...)    // PUT  /fhir/Patient/:id
}
```

The controller is **thin**: read the request, do HTTP-only checks, call the service, shape the response. No Prisma, no mapping.

### Pipes: `ParseUUIDPipe`

```ts
findById(@Param('id', ParseUUIDPipe) id: string)
```

Read it as: "take `id` from the URL, pass it through `ParseUUIDPipe`, then give it to me". If it isn't a UUID, the pipe throws `BadRequestException`, the method **never runs**, and the filter returns a 400 `OperationOutcome`.

In Lesson 13, `findById('xyz')` reached Postgres and came back as Prisma **P2007 → 500**. A 500 means "the server is broken". Here the *client* sent a bad id, so 400 is the honest answer. Validate at the edge, before the work starts.

> Passing the class (`ParseUUIDPipe`) lets Nest create it with DI. `new ParseUUIDPipe({ version: '4' })` lets you configure it. We accept any UUID version.

### POST: 201 and `Location`

```ts
@Post()
async create(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
  const patient = await this.patientService.create(assertPatient(body));
  res.setHeader('Location', `${this.baseUrl}/Patient/${patient.id}/_history/${patient.meta?.versionId}`);
  return patient;
}
```

- **201 is free.** Nest's default for `@Post()` is 201 and for everything else 200. You'd only need `@HttpCode(...)` to change that.
- **`passthrough: true` matters.** Without it, injecting `@Res()` means "I'll send the response myself", and Nest stops sending your return value (the request hangs). With it, you only borrow `res` to set a header.
- **Absolute URL from `FHIR_BASE_URL`.** FHIR wants `[base]/Patient/...`. We could build it from the request's `Host` header, but behind a proxy that's the wrong host, and the client controls it. So it's a validated env var with a dev default (`http://localhost:3001/fhir`). The search `Bundle`'s `fullUrl` will use the same value.

### `@Body() body: unknown`, then `assertPatient`

Writing `@Body() body: FhirPatient` would be a **lie**: TypeScript types disappear at runtime, and the body is whatever the client sent. `unknown` forces us to check before using it:

```ts
function assertPatient(body: unknown): FhirPatient {
  if ((body as { resourceType?: unknown } | undefined)?.resourceType !== 'Patient')
    throw new BadRequestException('Body must be a FHIR resource with resourceType "Patient"');
  return body as FhirPatient;
}
```

This is the **smallest** useful check: a POST of `{ "resourceType": "Observation" }` to `/fhir/Patient` is a 400, not a weird Patient. Full validation (required `name`, `gender` codes, date format) comes with DTOs and `ValidationPipe`.

### PUT: the id rule

```ts
if (patient.id !== id) throw new BadRequestException(...);
```

FHIR says: on update the body **must** contain an `id`, and it must equal the URL's id, otherwise 400. That's an HTTP-request rule (body vs URL), so it lives in the controller, not the service.

### The middleware: `application/fhir+json`

Writing the e2e test exposed this. Nest sets up Express's JSON parser for `Content-Type: application/json` only. A real FHIR client sends `application/fhir+json`, and for that the parser does nothing, so `@Body()` would be `undefined`.

```ts
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(json({ type: FHIR_JSON }))
      .forRoutes({ path: 'fhir/*path', method: RequestMethod.ALL });
  }
}
```

- Same parser (`json` from Express), different content type, only under `/fhir`.
- `'fhir/*path'`: a wildcard with a name (Nest 11+ / path-to-regexp v8 syntax; old tutorials show `'fhir/*'`).
- Registered in the module, not in `main.ts`, so e2e tests (which build from `AppModule`) get it too. Same reasoning as `APP_FILTER` in Lesson 09.
- `express` is now a **direct** dependency in `package.json` (5.x, the version Nest already used). Importing a package you didn't declare works only by luck of how npm lays out `node_modules`.
- **Malformed JSON** (`{"resourceType": "Pat`) → the parser throws a 400 error → our global filter → 400 `OperationOutcome`. Checked.

## 4. Tests

### Unit (`patient.controller.spec.ts`): the controller's own logic

Fake service and fake `ConfigService`. They check the `Location` value (including no `//` from a trailing slash in the base URL), that bad bodies get a 400 without calling the service (empty, other resource type, array), and the PUT id rule (missing, different).

They don't test routing or pipes. Those are Nest's code, and the e2e test covers them for real.

### e2e (`test/patient.e2e-spec.ts`): the whole stack against Postgres

| Test | Proves |
|---|---|
| POST → 201, server id, version 1, `Location` | create + middleware (`application/fhir+json` body) + interceptor |
| POST with plain `application/json` | both content types work |
| POST an Observation → 400 OperationOutcome | `assertPatient` + filter |
| GET reads back exactly what POST returned | round trip through mapper and DB |
| GET unknown → 404, GET `xyz` → **400** | service 404, `ParseUUIDPipe` |
| PUT → 200, version 2, `name` gone | atomic increment, full replace |
| PUT with mismatched id → 400, unknown id → 404 | id rule, P2025 |

`beforeAll`/`afterAll` (not `beforeEach`): one app for the file, and every created id is collected and removed with `deleteMany` at the end. After the run the table is empty again (checked).

> **Revision: `beforeAll` vs `beforeEach`.** `beforeEach` gives every test a fresh app (isolated but slower). Here the tests don't share state except rows we delete anyway, so one app is enough.

> **Revision: `unknown` vs `any`.** `any` turns type checking off. `unknown` means "could be anything, prove it before use". Use `unknown` for anything that comes from outside (request bodies, JSON, errors in `catch`).

## Try it yourself

With `npm run start:dev` running (and Docker up):

```bash
# create (note the Location header in the output)
curl -i -X POST http://localhost:3001/fhir/Patient \
  -H "Content-Type: application/fhir+json" \
  -d '{"resourceType":"Patient","name":[{"family":"Hossain","given":["Rahim"]}],"gender":"male","birthDate":"1990-05-20"}'

# read (paste the id)
curl -i http://localhost:3001/fhir/Patient/<id>

# errors
curl -i http://localhost:3001/fhir/Patient/xyz
curl -i http://localhost:3001/fhir/Patient/00000000-0000-4000-8000-000000000000
```

Then `npx prisma studio` and look at the row: that's the "DB columns" shape from Lesson 12.

(PowerShell: use `curl.exe`, not `curl`, and put the JSON in a file: `-d "@patient.json"`.)

## Gotchas

- **`@Res()` without `passthrough: true`** → Nest stops sending your return value, and the request hangs.
- **`@Body() body: SomeType` is not validation.** It's a compile-time claim. Use `unknown` and check, or a DTO + `ValidationPipe`.
- **`application/fhir+json` needs the extra body parser.** Without it, `@Body()` is `undefined`.
- **Wildcard routes in Nest 11+:** `'fhir/*path'`, not `'fhir/*'`.
- **The e2e suite writes to your dev database** (and cleans up). Don't run it against data you care about.

## Exercise

1. Run the "Try it yourself" requests. Then PUT the patient with a new `gender` and watch `versionId` and `lastUpdated` change.
2. Comment out the middleware in `AppModule` and run `npm run test:e2e`. Which tests fail, and with what status? Put it back.
3. Remove `passthrough: true` and call POST with curl. What happens? Put it back.
4. Add a `GET /fhir/Patient/:id/_history/:vid` route on paper only: what would the service need that we don't store yet? (Hint: we keep only the current version.)

## Check yourself

1. What's a pipe, and when does it run relative to the handler?
2. Why should `GET /fhir/Patient/xyz` be a 400 and not a 500?
3. Why is the `Location` URL built from an env var instead of the request's `Host` header?
4. What does `@Res({ passthrough: true })` change?
5. Why is the PUT id check in the controller and not in the service?
6. Why did we need the extra `json({ type: 'application/fhir+json' })` middleware, and why register it in `AppModule` instead of `main.ts`?
7. Why `@Body() body: unknown` instead of `@Body() body: FhirPatient`?
8. Middleware, guard, interceptor, pipe, filter: in what order do they run?
