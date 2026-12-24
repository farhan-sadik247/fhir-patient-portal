# Architecture Decision Records

Short records of important decisions. Add a new one whenever a choice is made that someone might later ask "why?" about.

Format: **Context → Decision → Consequences**

---

## ADR-001: NestJS as the main API
**Context:** Goal is to learn a structured Node.js backend framework. Developer already knows Angular.
**Decision:** NestJS for the main API.
**Consequences:** Angular-like modules and DI make it faster to learn. More boilerplate than Express, accepted for the learning value.

## ADR-002: One table per resource with JSONB + search columns
**Context:** FHIR resources are nested JSON. Real FHIR servers often use one generic table. Fully normalizing every field would be a lot of work.
**Decision:** Each resource type has its own Prisma model with a `resource` JSONB column (source of truth) plus indexed columns for search and access checks.
**Consequences:** Simple Prisma relations and clear Nest modules per resource. Search columns must be kept in sync by the mapper. Adding a new search param can mean a migration.

## ADR-003: Support a FHIR subset, not full compliance
**Context:** A complete FHIR server is a multi-year team effort.
**Decision:** Support 6 resources, read/search/create/update, a few search params each, `OperationOutcome` errors and `Bundle` search results.
**Consequences:** Achievable scope. The API is FHIR-shaped and understandable by FHIR developers, but not certified.

## ADR-004: `@medplum/fhirtypes` for TypeScript types
**Context:** Writing FHIR R4 types by hand is slow and error-prone.
**Decision:** Use Medplum's type package (Apache 2.0). Types only, no Medplum server.
**Consequences:** Correct types for free. One extra dependency.
**Update (2026-12-16, Lesson 07):** Installed `^5.2.20` as a **devDependency** (types are only needed at compile time, like `@types/*`). Always `import type`. Requires Node `^22.18 || >=24.2`. Ignore the Medplum-only types (`AccessPolicy`, `Bot`, `Project`, ...).

## ADR-005: FastAPI as a stateless sidecar
**Context:** Lab report parsing and data insights fit Python better. Running two frameworks on the same endpoints would split effort.
**Decision:** FastAPI service with no database, called only by NestJS through a queue processor, protected by an API key.
**Consequences:** Clear ownership (NestJS owns data). Adds a service to run and deploy. Added only in Phase 5.

## ADR-006: BullMQ on Redis for background work
**Context:** Reminders and lab report parsing should not block API requests.
**Decision:** BullMQ queues via `@nestjs/bullmq`, cron via `@nestjs/schedule`.
**Consequences:** Needs Redis locally and in production. Can be swapped for AWS SQS later when learning AWS. BullMQ 6 needs `ioredis` installed next to it.

## ADR-007: No delete for clinical resources
**Context:** Clinical records should not disappear.
**Decision:** No DELETE endpoints. Use status values (`cancelled`, `stopped`, `entered-in-error` later).
**Consequences:** Data stays auditable. UI must filter by status.

## ADR-008: MIT license, no copying from AGPL projects
**Context:** Project is open source and meant for a portfolio. Reference projects include AGPL ones (Ghostfolio, Twenty, Immich).
**Decision:** License this project MIT. AGPL projects may be read for ideas, but no code is copied from them.
**Consequences:** Anyone (including employers) can reuse this code freely.

## ADR-009: Keep NestJS 12 defaults (Vitest, oxlint, ESM); no Observe/Mau
**Context:** `nest new` on NestJS 12 creates an ESM project that uses Vitest for tests and oxlint for linting, while earlier plans said Jest and ESLint. It also wires in NestJS Observe (hosted monitoring), adds `@nestjs/mau` (hosted deployment) and writes AI-agent files (`AGENTS.md`, skills).
**Decision:** Keep Vitest, oxlint, Prettier and ESM as generated. Remove Observe, Mau, the `deploy` script and the generated agent files.
**Consequences:** We follow the framework's defaults and current docs. Relative imports end in `.js`; mocks use `vi.fn()`. Monitoring and deployment stay deliberate choices for Phase 7. npm 10 crashes when it resolves this dependency tree from scratch (an arborist peer-deps bug); the first install used npm 11, and npm 10 installs fine from the lockfile.

## ADR-010: Zod for env validation, with a custom `validate` function
**Context:** `@nestjs/config` needs a schema to check environment variables at startup. The Nest docs show Joi; `@nestjs/config` 12 also accepts any Standard Schema library (Zod, ArkType) through `validationSchema`.
**Decision:** Use Zod 4 and pass our own `validateEnv()` function as `validate`, not `validationSchema`.
**Consequences:** The `Env` type is inferred from the schema (`z.infer`), so each variable is declared once and `ConfigService<Env, true>` is fully typed. Our own function lets us format the error message and unit-test validation without starting Nest. Zod is also the usual choice on the Next.js side, so the frontend can reuse the same skill.

## ADR-011: Prisma 7.10.1 pinned, `pg` driver adapter, generated client not committed
**Context:** On 2026-12-15, npm's `latest` tag for `prisma` pointed to `8.0.0-rc.43` (a release candidate) while `@prisma/client` was `7.10.1`, so a plain install would mix major versions. Prisma 7 requires a driver adapter and a `prisma.config.ts`, and `prisma init` also writes AI-agent skill folders and its own `.gitignore`.
**Decision:** Pin `prisma`, `@prisma/client` and `@prisma/adapter-pg` to exactly `7.10.1`. Connect through `@prisma/adapter-pg`. Generate the client into `src/generated/prisma` (git-ignored, rebuilt by `postinstall`). Remove the agent skill files and nested `.gitignore` that `prisma init` created. `PrismaService` runs `SELECT 1` at startup so the app fails fast when the database is unreachable.
**Consequences:** Upgrading Prisma is a deliberate change (bump all three together). The app needs Postgres running to start, and e2e tests need it too. The CLI reads `DATABASE_URL` through `prisma.config.ts` (with `dotenv`); the app reads it through `ConfigService`.

## ADR-012: Request bodies validated with Zod schemas and Nest's `StandardSchemaValidationPipe`
**Context:** FHIR bodies are typed with `@medplum/fhirtypes` interfaces, which don't exist at runtime, so the controller only checked `resourceType`. The usual Nest approach is DTO classes with `class-validator` + `ValidationPipe`, but FHIR JSON is deeply nested (one class per data type would duplicate fhirtypes) and open (extensions, fields we don't check), and `ValidationPipe`'s `whitelist` would strip those. `@nestjs/common` 12 ships `StandardSchemaValidationPipe` and a `schema` option on `@Body()`/`@Query()`/`@Param()`, which accept any Standard Schema library, including the Zod 4 we already use (ADR-010).
**Decision:** One Zod schema per FHIR resource body (`patient.schema.ts`), using `z.looseObject` so unchecked fields are kept. Attach it with `@Body({ schema })`. Register `StandardSchemaValidationPipe` globally with `APP_PIPE`. Check only the fields in `docs/FHIR_GUIDE.md` (ADR-003); rules that need more than the body (PUT id = URL id) stay in the controller. A compile-time type check keeps each schema's output assignable to its fhirtypes type. No `class-validator`.
**Consequences:** No new dependencies. Every problem in a body comes back at once, as one `OperationOutcome` issue each, prefixed with its path (`name.0: ...`). Schemas are plain values, unit-tested with `safeParse` without Nest. Tutorials and interviews mostly show `class-validator` DTOs, so Lesson 18 explains both. Zod 4's `z.toJSONSchema()` can later feed Swagger real body schemas.

## ADR-013: argon2id for password hashing (not bcrypt)
**Context:** The roadmap said bcrypt. OWASP's Password Storage Cheat Sheet ranks argon2id first and bcrypt as a legacy option; bcrypt also ignores everything after the first 72 bytes of a password. The native `bcrypt` package downloads its compiled binary in an install script, and npm 11 blocks install scripts that aren't approved (`allowScripts`); `bcryptjs` avoids that but is pure JS and keeps the 72-byte limit.
**Decision:** Use the `argon2` package (argon2id) through two plain functions, `hashPassword()` and `verifyPassword()` in `apps/api/src/users/password.ts`, with the settings written out (64 MiB, 3 iterations, 4 lanes; the library defaults, above OWASP's minimum). Its prebuilt binaries ship inside the package, so it works on Windows without running its install script (checked on 2026-12-17 with `argon2@0.45.3`).
**Consequences:** Each hash takes about 0.1 s and 64 MiB of memory, which is on purpose and fine for logins. The hash string carries its own algorithm, settings and salt, so the settings can be raised later and old hashes still verify (`needsRehash()` can upgrade them at login). If a platform ever lacks a prebuilt binary, `bcryptjs` is the fallback.

## ADR-014: A Postgres exclusion constraint prevents double booking
**Context:** Two patients can book the same practitioner at the same moment. A "is it free?" query before the insert can't prevent that, because neither request sees the other's unsaved row. A unique index only compares equal values, not overlapping times. Alternatives were a serializable transaction with retries, or a lock per practitioner.
**Decision:** An exclusion constraint on `Appointment`: no two `booked` rows with the same `practitionerId` and overlapping `tsrange(start, end)`. The service only inserts and turns Postgres error `23P01` into a 409. The constraint (and a check that `end` is after `start`) is in a hand-written migration, because Prisma's schema language can't describe it. It needs the `btree_gist` extension.
**Consequences:** Double booking is impossible from any code path, also a script or `psql`. The rule is invisible in `schema.prisma`, so a comment there points to the migration. The production database must allow `btree_gist` (check this in Phase 7). `prisma migrate diff` shows no difference, so Prisma leaves the constraint alone.

## ADR-015: The browser talks only to Next.js; the token is in an httpOnly cookie
**Context:** The frontend needs the API's JWT for every call. In `localStorage`, any injected script could read it, and calls from the browser would need CORS in NestJS.
**Decision:** Next.js works as a backend for the frontend. Server Actions log in and store the token in an httpOnly, `SameSite=Lax` cookie that expires with the token. Server Components and Server Actions call NestJS through one helper (`apps/web/lib/api.ts`). Plain Tailwind, no component library.
**Consequences:** No token in browser code and no CORS. Every request makes one extra hop, also uploads (`bodySizeLimit` is 6 MB). Access rules stay in NestJS; checks in Next.js only choose what to show. Logging out deletes the cookie, but a copied token stays valid until it expires (max 1 hour).
