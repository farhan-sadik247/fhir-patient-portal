# Learning Log

One line per new concept learned, with where it is used in the code. Claude Code adds an entry when it introduces something new; I add my own notes in my own words.

Use this to revise before interviews.

| Date | Concept | What it is (my words) | Where in code | Angular equivalent |
|---|---|---|---|---|
| 2026-12-14 | Docker image vs container | | `docker-compose.yml` | (none; like class vs instance) |
| 2026-12-14 | Docker Compose service, port mapping, volume, healthcheck | | `docker-compose.yml` | (none) |
| 2026-12-14 | Module | | `apps/api/src/app.module.ts` | `NgModule` |
| 2026-12-14 | Provider / Service | | `apps/api/src/app.service.ts` | `@Injectable()` service |
| 2026-12-14 | Dependency injection | | `AppController` constructor | Same DI idea |
| 2026-12-14 | Controller | | `apps/api/src/app.controller.ts` | (no direct match; like a route handler) |
| 2026-12-14 | Bootstrap (`NestFactory`) | | `apps/api/src/main.ts` | `bootstrapApplication()` |
| 2026-12-14 | Testing module (`Test.createTestingModule`) | | `apps/api/src/app.controller.spec.ts` | `TestBed.configureTestingModule` |
| 2026-12-14 | ESM (`.js` imports, top-level `await`) | | `apps/api/src/main.ts` | (none) |
| 2026-12-15 | Environment variables, `.env` vs `.env.example` | | `apps/api/.env.example` | `environment.ts` (but build-time) |
| 2026-12-15 | Dynamic module (`forRoot()`) | | `apps/api/src/app.module.ts` | `RouterModule.forRoot()` |
| 2026-12-15 | Global module (`isGlobal: true`) | | `apps/api/src/app.module.ts` | `providedIn: 'root'` |
| 2026-12-15 | `ConfigService` (typed with `ConfigService<Env, true>`) | | `apps/api/src/main.ts` | (none) |
| 2026-12-15 | Fail-fast config validation with a Zod schema (`z.infer`) | | `apps/api/src/config/env.schema.ts` | Reactive form `Validators` (but for config) |
| 2026-12-15 | ORM + Prisma (schema, CLI, generated client) | | `apps/api/prisma/schema.prisma` | Typed API client from codegen |
| 2026-12-15 | Driver adapter (`@prisma/adapter-pg`) | | `apps/api/src/prisma/prisma.service.ts` | (none) |
| 2026-12-15 | Lifecycle hooks (`OnModuleInit`, `OnModuleDestroy`) + `enableShutdownHooks()` | | `apps/api/src/prisma/prisma.service.ts`, `main.ts` | `ngOnInit`, `ngOnDestroy` |
| 2026-12-15 | `@Global()` module + `exports` | | `apps/api/src/prisma/prisma.module.ts` | `providedIn: 'root'` |
| 2026-12-16 | Feature module (imported by `AppModule`) | | `apps/api/src/health/health.module.ts` | Feature `NgModule` |
| 2026-12-16 | Route paths (`@Controller('api/health')`, `@Get()`) vs global prefix | | `apps/api/src/health/health.controller.ts` | Route config / Next.js `route.ts` |
| 2026-12-16 | Built-in HTTP exceptions (`ServiceUnavailableException` → 503) | | `apps/api/src/health/health.controller.ts` | (none; like `new Response(..., { status })`) |
| 2026-12-16 | `useValue` fake provider in a testing module | | `apps/api/src/health/health.controller.spec.ts` | `{ provide, useValue }` in `TestBed` |
| 2026-12-16 | Linter vs formatter (oxlint, Prettier, `no-floating-promises`) | | `apps/api/.oxlintrc.json`, `apps/api/.prettierrc` | `ng lint` (angular-eslint) + Prettier |
| 2026-12-16 | Line endings (CRLF vs LF), `.gitattributes` | | `.gitattributes` | (none) |
| 2026-12-16 | FHIR resource (`resourceType`, `id`, `meta`), R4 data types (`HumanName`) | | `docs/lessons/07-fhir-resources-and-fhirtypes.md` | (none; like a typed API response model) |
| 2026-12-16 | Type-only import (`import type`), types-only package as devDependency | | `apps/api/package.json` | `import { Hero } from './hero'` for interfaces |
| 2026-12-16 | FHIR Bundle (`searchset`, `total`, `link`, `entry`, `fullUrl`) | | `apps/api/src/fhir/common/bundle.ts` | (none; like a paged API response wrapper) |
| 2026-12-16 | FHIR Reference (`Type/id`) | | `apps/api/src/fhir/common/reference.ts` | (none; like a foreign key in a URL) |
| 2026-12-16 | Plain function vs Nest provider (no DI needed when there are no dependencies) | | `apps/api/src/fhir/common/` | A pure util function vs an `@Injectable()` service |
| 2026-12-16 | Exception filter (`@Catch()`, `ArgumentsHost`, `BaseExceptionFilter`, `super.catch`) | | `apps/api/src/fhir/common/fhir-exception.filter.ts` | `ErrorHandler` + `catchError` in an `HttpInterceptor` |
| 2026-12-16 | Global enhancer via `APP_FILTER` provider (vs `app.useGlobalFilters`) | | `apps/api/src/app.module.ts` | `{ provide: ErrorHandler, useClass: ... }` / `HTTP_INTERCEPTORS` |
| 2026-12-16 | FHIR OperationOutcome (`issue`: `severity`, `code`, `diagnostics`) | | `apps/api/src/fhir/common/operation-outcome.ts` | (none; like an error response body) |
| 2026-12-16 | Interceptor (`NestInterceptor`, `ExecutionContext`, `CallHandler`, `next.handle()` + `tap`) | | `apps/api/src/fhir/common/fhir-content-type.interceptor.ts` | `HttpInterceptor` (`next.handle(req).pipe(...)`) |
| 2026-12-16 | Test-only controller in an e2e testing module | | `apps/api/test/fhir-common.e2e-spec.ts` | A test host component in `TestBed` |
| 2026-12-16 | Migration (`prisma migrate dev`, SQL files in git, `_prisma_migrations` table) | | `apps/api/prisma/migrations/` | (none; like git history for the database) |
| 2026-12-16 | JSONB column + copied-out search columns (ADR-002), `@db.Uuid`, `@db.Date`, `@updatedAt`, index | | `apps/api/prisma/schema.prisma` | (none) |
| 2026-12-16 | Mapper / data-mapping layer (DB row ↔ FHIR JSON, JSON is the source of truth) | | `apps/api/src/fhir/patient/patient.mapper.ts` | A `toViewModel(dto)` function in an RxJS `map()` |
| 2026-12-16 | Prisma generated model types, import aliases (`Patient as PatientRow`), `as unknown as` cast | | `apps/api/src/fhir/patient/patient.mapper.ts` | Types from an OpenAPI code generator |
| 2026-12-16 | FHIR partial dates (`1990`, `1990-05`, `1990-05-20`) | | `apps/api/src/fhir/patient/patient.mapper.ts` | (none) |
| 2026-12-16 | Domain service with an injected dependency; module `exports` | | `apps/api/src/fhir/patient/patient.service.ts`, `patient.module.ts` | `HeroService` injecting `HttpClient`; `NgModule` `exports` |
| 2026-12-16 | FHIR create / read / update interactions (PUT = full replace, no update-as-create) | | `apps/api/src/fhir/patient/patient.service.ts` | (none; a fixed REST contract) |
| 2026-12-16 | Atomic update (`increment`) vs read-then-write race; Prisma error codes (P2025, P2007) | | `apps/api/src/fhir/patient/patient.service.ts` | (none) |
| 2026-12-16 | Pipe (`ParseUUIDPipe`): validate/transform one argument before the handler | | `apps/api/src/fhir/patient/patient.controller.ts` | Route guard/resolver checking `:id` |
| 2026-12-16 | `@Param`, `@Body`, `@Res({ passthrough: true })` + `Location` header; `@Post` defaults to 201 | | `apps/api/src/fhir/patient/patient.controller.ts` | `ActivatedRoute.params`; `NextResponse.json(body, { headers })` |
| 2026-12-16 | Middleware (`NestModule.configure`, `MiddlewareConsumer`), body parser for `application/fhir+json` | | `apps/api/src/app.module.ts` | Next.js `middleware.ts` |
| 2026-12-16 | FHIR search semantics: parameter types (string/token/date), modifiers, date prefixes, partial dates as ranges, AND (repeat) / OR (comma), lenient unknown params | | `apps/api/src/fhir/common/search-params.ts` | (none; like a typed filter from `queryParamMap`) |
| 2026-12-16 | Parse, don't validate (typed `PatientSearch` at the edge, 400 on bad input) | | `apps/api/src/fhir/patient/patient-search.ts` | Mapping `queryParamMap` to a typed filter object |
| 2026-12-16 | `@Query()` + building a Prisma `where` (`AND`/`OR`, `mode: 'insensitive'`, empty OR = nothing) | | `apps/api/src/fhir/patient/patient-where.ts`, `patient.controller.ts` | `ActivatedRoute.queryParams`; building `HttpParams` |
| 2026-12-16 | JSONB containment (`@>`, Prisma `array_contains`) for exact name search | | `apps/api/src/fhir/patient/patient-where.ts` | (none) |
| 2026-12-16 | LIKE wildcards (`%`, `_`) and escaping them | | `apps/api/src/fhir/patient/patient-where.ts` | (none; like escaping regex characters) |
| 2026-12-16 | `$transaction([...])`, offset pagination, stable ordering, `self`/`next` links | | `apps/api/src/fhir/patient/patient.service.ts`, `fhir/common/search-links.ts` | `forkJoin`; a paginated API's `next` URL |
| 2026-12-17 | OpenAPI + Swagger UI (`DocumentBuilder`, `SwaggerModule.createDocument/setup`) | | `apps/api/src/swagger.ts` | Storybook for HTTP endpoints; OpenAPI client generators |
| 2026-12-17 | `@Api*` decorators (metadata only), type erasure → hand-written typed examples | | `apps/api/src/fhir/patient/patient.controller.ts`, `patient.examples.ts` | Why DI needs an `InjectionToken` for an interface |
| 2026-12-17 | Validation pipe with a schema (`@Body({ schema })`, `StandardSchemaValidationPipe`, global via `APP_PIPE`) | | `apps/api/src/app.module.ts`, `fhir/patient/patient.controller.ts` | Reactive form `Validators`, but on the server |
| 2026-12-17 | Zod object schemas (`looseObject` keeps unknown keys, `refine`, `enum`, `safeParse`); DTO classes + `class-validator` as the alternative | | `apps/api/src/fhir/patient/patient.schema.ts` | A typed `FormGroup` definition |
| 2026-12-17 | Compile-time type assertion (`AssertTrue<A extends B ? true : false>`) | | `apps/api/src/fhir/patient/patient.schema.ts` | (none) |
| 2026-12-17 | Password hashing (hash vs encryption, salt, cost factor, argon2id, constant-time verify) | | `apps/api/src/users/password.ts` | (none; never done in the browser) |
| 2026-12-17 | Prisma `enum`, optional one-to-one relation (`@unique` FK, `onDelete: Restrict`), `omit` to hide a field | | `apps/api/prisma/schema.prisma`, `src/users/users.service.ts` | (none) |
| 2026-12-17 | Unique index as the source of truth (P2002 → 409 `ConflictException`), error shape with a driver adapter | | `apps/api/src/users/users.service.ts` | (none) |
| 2026-12-17 | JWT (header.payload.signature; signed not encrypted; `sub`, `iat`, `exp`), `JwtService.signAsync` | | `apps/api/src/auth/auth.service.ts` | The token an Angular `HttpInterceptor` adds as `Authorization: Bearer` |
| 2026-12-17 | Async dynamic module (`JwtModule.registerAsync` with `inject` + `useFactory`) | | `apps/api/src/auth/auth.module.ts` | Provider with `useFactory` + `deps` |
| 2026-12-17 | Interactive transaction across services (`$transaction(async (tx) => ...)`, optional `db` param), rollback | | `apps/api/src/auth/auth.service.ts`, `patient.service.ts`, `users.service.ts` | (none) |
| 2026-12-17 | User enumeration (same 401 message and same timing via a dummy hash) | | `apps/api/src/auth/auth.service.ts` | (none) |
| 2026-12-18 | Guard (`CanActivate`, global via `APP_GUARD`, order matters); authentication (401) vs authorization (403) | | `apps/api/src/auth/jwt-auth.guard.ts`, `roles.guard.ts`, `app.module.ts` | `CanActivate` route guard, but on the server |
| 2026-12-18 | Passport strategy (`passport-jwt`): Bearer token → signature + `exp` check → `request.user` | | `apps/api/src/auth/jwt.strategy.ts` | (none; a NextAuth provider is close) |
| 2026-12-18 | Metadata decorators (`SetMetadata`: `@Public()`, `@Roles()`) read with `Reflector` | | `apps/api/src/auth/public.decorator.ts`, `roles.decorator.ts` | `data: { roles: [...] }` on a route, read in the guard |
| 2026-12-18 | Param decorator (`createParamDecorator`: `@CurrentUser()`) | | `apps/api/src/auth/current-user.decorator.ts` | A `useCurrentUser()` hook |
| 2026-12-18 | Ownership check in the service (IDOR / OWASP BOLA): `@CurrentUser()` passed to the service, 403 before the query | | `apps/api/src/fhir/patient/patient.service.ts` | `if (post.authorId !== session.user.id)` in a Next.js route handler |
| 2026-12-18 | Second feature module with the same file pattern; sharing code only when a second user appears | | `apps/api/src/fhir/practitioner/`, `fhir/common/` | Feature folders + `shared/` |
| 2026-12-18 | FHIR Practitioner and the CodeableConcept datatype (`text` and/or `coding`) | | `apps/api/src/fhir/practitioner/practitioner.schema.ts`, `fhir/common/datatypes.schema.ts` | (none) |
| 2026-12-18 | Allow-list authorization (list who may, refuse the rest) | | `apps/api/src/fhir/practitioner/practitioner.service.ts` | (none) |
| 2026-12-18 | Class-level `@Roles()`; a service that orchestrates other modules' services in one transaction | | `apps/api/src/admin/` | `canActivate` on a parent route; a facade service |
| 2026-12-18 | Seeding (`prisma db seed`, `tsx`), idempotent script, nested write | | `apps/api/prisma/seed.ts` | Mock data for `json-server` |
| 2026-12-19 | One-to-many relation, foreign keys, composite index (column order) | | `apps/api/prisma/schema.prisma` | A parent object with an array of children |
| 2026-12-19 | Race condition and flaky tests (files run in parallel on one database) | | `apps/api/test/patient.e2e-spec.ts` | Two `fetch` calls where the slower one wins |
| 2026-12-19 | Cross-field validation, FHIR `instant` (time zone required) | | `apps/api/src/fhir/appointment/appointment.schema.ts` | A validator on a `FormGroup` |
| 2026-12-19 | Exclusion constraint, hand-written migration (`--create-only`), 409 Conflict | | `apps/api/prisma/migrations/20261219133529_prevent_double_booking` | (none) |
| 2026-12-19 | Row-level access: the access rule inside the query | | `apps/api/src/fhir/appointment/appointment-where.ts` | (none) |
| 2026-12-19 | Pure functions with `now` as a parameter; `@Query({ schema })` | | `apps/api/src/slots/` | A pure pipe |
| 2026-12-22 | Optimistic locking (`versionId` in the `where` → 409), state transition rules on a full-replace `PUT` | | `apps/api/src/fhir/appointment/appointment.service.ts` | ETag / `If-Match` check |
| 2026-12-22 | Optional one-to-one relation (`?` + `@unique`; NULLs never collide) | | `apps/api/prisma/schema.prisma` | Optional property |
| 2026-12-22 | Cross-field validation (`.refine()` on the object with `path`); Prisma `null` (clear) vs `undefined` (leave) | | `apps/api/src/fhir/encounter/` | Validator on a `FormGroup` |
| 2026-12-22 | Foreign key (row exists) vs service check (rows agree) | | `apps/api/src/fhir/encounter/encounter.service.ts` | (none) |
| 2026-12-22 | Transaction across two resources, rollback on throw; shared module (`exports` + `imports`) | | `apps/api/src/fhir/encounter/encounter.service.ts`, `encounter.module.ts` | `NgModule` `exports` |
| 2026-12-22 | Sorting with empty values (`nulls: 'first'`); NULL matches no comparison in SQL | | `apps/api/src/fhir/encounter/encounter.service.ts` | Custom compare function in `sort()` |
| 2026-12-22 | Prisma relation filter (`some` = SQL `EXISTS`), least privilege | | `apps/api/src/fhir/patient/patient-where.ts` | `Array.prototype.some` |
| 2026-12-22 | Single source of truth for a rule (`isSlot` compares with the offered list); time zones with `Intl.DateTimeFormat` | | `apps/api/src/slots/slots.ts` | `DatePipe` with a time zone |
| 2026-12-22 | Seeding relative dates, passing `now` in so time can be tested | | `apps/api/prisma/seed/seed-visits.ts` | Pure function with a date parameter |
| 2026-12-23 | One-to-many relation (foreign key without `@unique`) | | `apps/api/prisma/schema.prisma` | Array property |
| 2026-12-23 | FHIR `Timing` (a schedule as data); `z.strictObject` vs `z.looseObject` | | `apps/api/src/fhir/medication-request/medication-request.schema.ts` | `FormGroup` validator |
| 2026-12-23 | Relation filter (`where` on a linked row), one access rule built on another | | `apps/api/src/fhir/medication-request/medication-request-where.ts` | `filter()` on a nested object |
| 2026-12-23 | Status transitions; checking both the stored row and the body on update | | `apps/api/src/fhir/medication-request/medication-request.service.ts` | Reducer |
| 2026-12-23 | Composite index: exact matches first, sort column last | | `apps/api/prisma/schema.prisma` | `Map` inside a `Map` |
| 2026-12-23 | FHIR choice type `value[x]`, `component`, LOINC codes | | `apps/api/src/fhir/observation/observation.schema.ts` | Union type |
| 2026-12-23 | Shared checks as plain functions; comparing two optional ids (`null === null`) | | `apps/api/src/fhir/common/write-checks.ts` | Helper in `utils/` |
| 2026-12-23 | Token search (`system\|code`); table-driven tests with `it.each` | | `apps/api/src/fhir/observation/observation-search.ts` | `it.each` in Jest |
| 2026-12-23 | Idempotent seeding per visit, relation `_count`, discriminated union | | `apps/api/prisma/seed.ts`, `prisma/seed/seed-records.ts` | `type` field of a Redux action |
| 2026-12-23 | Schedule → moments: count days in local time, convert to UTC last; a limit on input that creates work | | `apps/api/src/reminders/dose-times.ts` | Pure pipe |
| 2026-12-23 | `onDelete: Cascade` for derived data; delete and rebuild in one transaction | | `apps/api/src/reminders/reminders.service.ts` | Replacing an array in state |
| 2026-12-23 | Cron job (`@nestjs/schedule`, `@Cron`); claim before sending | | `apps/api/src/reminders/reminder.cron.ts` | `setInterval`, disabling a button on click |
| 2026-12-23 | Queue and producer (`@nestjs/bullmq`, `@InjectQueue`, `jobId` against duplicates) | | `apps/api/src/reminders/reminders.service.ts` | A list of actions waiting for an effect |
| 2026-12-23 | Processor / worker (`@Processor`, `WorkerHost`), retries with backoff, giving a claim back | | `apps/api/src/reminders/reminder.processor.ts` | RxJS `retry({ count, delay })` |
| 2026-12-23 | Calculate instead of store; composite primary key as the claim | | `apps/api/src/reminders/appointment-reminders.service.ts` | `computed()` instead of a second signal |
| 2026-12-24 | FastAPI app, dependency as a guard (`Depends`), Pydantic settings, virtual environment | | `services/insights/app/main.py`, `security.py`, `config.py` | Route handlers + Zod; `node_modules` |
| 2026-12-24 | File upload checks, `def` vs `async def`, strict parsing (`fullmatch`) | | `services/insights/app/routers/parse.py`, `parsing/lab_values.py` | `FormData`; blocking the event loop |
| 2026-12-24 | File upload (`FileInterceptor`, Multer), custom pipe, 202 Accepted | | `apps/api/src/uploads/uploads.controller.ts`, `parse-pdf.pipe.ts` | `FormData`; an Angular pipe, but for input |
| 2026-12-24 | `HttpService` + `firstValueFrom`; temporary vs permanent errors in a job | | `apps/api/src/insights/insights.client.ts`, `src/uploads/uploads.service.ts` | `HttpClient` |
| 2026-12-24 | Action endpoint; a throw in a transaction undoes the claim too | | `apps/api/src/uploads/uploads.service.ts` | Server Action |
| 2026-12-24 | Proxy to another service, data minimization, 503 vs retry | | `apps/api/src/insights/trends.service.ts`, `services/insights/app/insights/trends.py` | `rewrites` in Next.js |
| 2026-12-24 | BFF: the token in an httpOnly cookie, the browser talks only to Next.js | | `apps/web/lib/session.ts`, `lib/api.ts` | (Next.js) |
| 2026-12-24 | Polling a background job with `router.refresh()` | | `apps/web/app/(portal)/uploads/[id]/refresh-while-waiting.tsx` | (Next.js) |
| 2026-12-24 | Being a client of our own FHIR API: Bundles, `_id=a,b` instead of N+1, 409 for stale data | | `apps/web/lib/fhir.ts`, `app/(portal)/appointments/actions.ts` | (Next.js) |
| 2026-12-24 | Chart in plain SVG: a scale from value to pixel; grouping results by LOINC code; the page works without FastAPI | | `apps/web/components/trend-chart.tsx`, `lib/chart.ts`, `app/(portal)/results/` | (Next.js) |
| 2026-12-24 | `PUT` is a full replace: read-modify-write, and what a lost update is | | `apps/web/lib/profile.ts`, `app/(portal)/profile/actions.ts` | (Next.js) |
| 2026-12-24 | Appointment (plan) vs Encounter (what happened); a bound Server Action as a prop | | `apps/web/app/(portal)/schedule/page.tsx`, `components/action-button.tsx` | (Next.js) |
| 2026-12-24 | Form → FHIR in plain functions; FHIR `Timing`; plausibility checks | | `apps/web/lib/records.ts`, `app/(portal)/visits/actions.ts` | (Next.js) |
| | Pipe | | | Pipes, but for validating/transforming input |
| | Guard | | | Route guards (`CanActivate`) |
| | Custom decorator | | | |
| | Cron job | | | |
| | FHIR resource | | | |
| | FHIR Bundle | | | |
| | OperationOutcome | | | |

## Questions to revisit

- 

## Mistakes I made and what I learned

- 
