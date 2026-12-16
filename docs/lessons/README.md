# Lesson notes

Full notes for each lesson, written to revise from later (and before interviews). Each lesson has the new terms, the concept, the code with explanations, revision boxes and an exercise.

The one-line summary of each concept is in [LEARNING_LOG.md](../LEARNING_LOG.md); this folder has the details.

| # | Lesson | Roadmap step | Main topics |
|---|---|---|---|
| 00 | [Stack overview](00-stack-overview.md) | Monorepo folders | What each tool is for, monorepo, `.gitignore`, `.gitkeep` |
| 01 | [Docker and Docker Compose](01-docker-compose.md) | `docker-compose.yml` | Image, container, port mapping, volume, healthcheck, Redis eviction |
| 02 | [Your first NestJS project](02-nest-first-project.md) | `nest new api` | Module, controller, provider, DI, bootstrap, testing module, ESM; revision: decorators, async/await, parameter properties, `??` |
| 03 | [Configuration and env validation](03-config-and-env-validation.md) | `@nestjs/config` with env validation | `.env` / `.env.example`, dynamic module (`forRoot`), global module, `ConfigService`, Zod schema, fail fast; revision: `typeof` in types, `z.infer`, generics, object rest |
| 04 | [Prisma setup](04-prisma-setup.md) | Prisma init, `PrismaModule` + `PrismaService` | ORM, schema/CLI/client, code generation, driver adapter, lifecycle hooks, `@Global()`, shutdown hooks, npm dist-tags; revision: `postinstall`, `extends`/`implements`/`super`, `try/catch` + `cause`, unit vs e2e |
| 05 | [Health endpoint](05-health-endpoint.md) | `GET /api/health` | Feature module, route paths vs global prefix, HTTP exceptions (503), service vs controller split, `useValue` fakes in tests; revision: `ReturnType<typeof vi.fn>`, `as unknown as`, `satisfies` |
| 06 | [Linting, formatting and line endings](06-lint-and-format.md) | oxlint + Prettier | Linter vs formatter, oxlint rules, type-aware linting, Prettier config, `format:check`, CRLF vs LF, `core.autocrlf`, `.gitattributes` |
| 07 | [FHIR resources and `@medplum/fhirtypes`](07-fhir-resources-and-fhirtypes.md) | `@medplum/fhirtypes` installed | FHIR resource, `resourceType`/`id`/`meta`, data types (`HumanName`, `ContactPoint`), cardinality, code sets, types-only package, `import type`, dev vs prod dependencies; revision: literal union types, `readonly`, excess property checks |
| 08 | [FHIR common helpers](08-fhir-common-helpers.md) | `fhir/common`: `buildBundle()`, `buildMeta()`, `parseReference()` | Bundle (searchset), `fullUrl`, paging links, Reference, plain functions vs providers, return `undefined` vs throw; revision: generics with constraints, regex capture groups, destructuring with holes, `it.each` |
| 09 | [Exception filters and OperationOutcome](09-exception-filters.md) | `FhirExceptionFilter` → `OperationOutcome` | Exception filter, `@Catch()`, `ArgumentsHost`, `BaseExceptionFilter`, `APP_FILTER`, filter scopes, request lifecycle, OperationOutcome, not leaking errors; revision: `override`, `instanceof` narrowing, `unknown`, `mockReturnValue` for chained calls |
| 10 | [Interceptors](10-interceptors.md) | `FhirContentTypeInterceptor` | Interceptor, `ExecutionContext`, `CallHandler`, before/after, RxJS `tap` on the server, `APP_INTERCEPTOR`, `@Header()` alternative, test-only controller in e2e; revision: cold Observables, `of`/`throwError`/`firstValueFrom` |
| 11 | [Prisma model and first migration](11-prisma-migrations.md) | Patient Prisma model + migration | Migration, `migrate dev` vs `deploy`, `_prisma_migrations`, JSONB, search columns, `@db.Uuid`, `@db.Date`, `@updatedAt`, btree vs trigram index, `prisma generate`; revision: JSONB key order, UTC timestamps |
| 12 | [The Patient mapper](12-patient-mapper.md) | `PatientMapper` (row ↔ FHIR JSON) | Mapper / data-mapping layer, plain functions vs provider, Prisma model types, import aliases, stripping server-assigned `id`/`meta`, FHIR partial dates, JSON as source of truth, test data builder; revision: `as unknown as`, `filter` type guards, `flatMap` |
| 13 | [`PatientService`: create, read, update](13-patient-service.md) | `POST`/`GET`/`PUT /fhir/Patient` (part 1: service) | Domain service, injected `PrismaService`, FHIR create/read/update, PUT = full replace, no update-as-create, atomic `increment` vs race condition, Prisma error codes (P2025, P2007), rethrow unknown errors, module `exports`, fake-vs-real-DB check; revision: `rejects.toThrow`/`toBe`/`toBeInstanceOf`, `expect.objectContaining` |
| 14 | [`PatientController`: the first real FHIR endpoints](14-patient-controller.md) | `POST`/`GET`/`PUT /fhir/Patient` (part 2: controller) | Pipes (`ParseUUIDPipe`), `@Param`/`@Body`, `@Res({ passthrough })`, 201 + `Location`, `_history`, `FHIR_BASE_URL`, PUT id rule, middleware + body parser for `application/fhir+json`, full request lifecycle, e2e against the real DB with cleanup; revision: `beforeAll` vs `beforeEach`, `unknown` vs `any` |
| 15 | [Reading FHIR search parameters](15-fhir-search-params.md) | Search (part 1: parsing) | Search parameter types (string, token, date), modifiers (`:exact`, `:contains`), date prefixes, partial dates as ranges, AND/OR, lenient unknown params, `applied` for the self link, paging limits, parse don't validate, Express query parser; revision: half-open ranges, `continue` in `switch`, `as const` |
| 16 | [Patient search: query, Bundle and paging](16-patient-search.md) | Search (part 2: query + route) | `@Query()`, Prisma `where` composition (AND/OR, `mode: 'insensitive'`), empty OR vs empty AND, `:exact` via JSONB containment (`@>`, `array_contains`), LIKE wildcard escaping, `$transaction`, offset paging, stable `orderBy`, `self`/`next` links, following `next` in e2e; revision: faking `$transaction`, `new URL()` |

## How to revise

1. Read the **New terms** table and try to explain each term out loud before reading the meaning.
2. Re-read the code walkthrough with the real file open next to it.
3. Do the exercise again from memory.
4. Answer the **Check yourself** questions at the end without looking.
