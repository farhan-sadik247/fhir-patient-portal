# Handoff: where we stopped

**Last session:** 2026-12-16
**Current phase:** Phase 1 (Patient module)
**Next step:** Swagger at `/docs` (last Phase 1 item, Lesson 17)

Read this first, then say to Claude: **"/next-step"** (or "continue from HANDOFF.md").

---

## 1. Start of day checklist

```bash
# 1. Open Docker Desktop and wait until it says "Engine running"
#    (if you skip this: "failed to connect to the docker API at npipe:..." error)

# 2. Start the database and Redis (from the repo root)
docker compose up -d
docker compose ps            # both should say (healthy)

# 3. Start the API in watch mode
cd apps/api
npm run start:dev            # logs "Connected to PostgreSQL", then http://localhost:3001 → "Hello World!"
```

The API now **needs Postgres running** to start (Lesson 04). No Docker = "Cannot connect to PostgreSQL" error.

New machine or fresh clone? In `apps/api`: `cp .env.example .env`, then `npm install` (it also runs `prisma generate`).

End of day: `docker compose down` (keeps your data).

---

## 2. What's done

| Step | Status | Lesson notes |
|---|---|---|
| Docs cleaned up and moved to the repo root | ✅ | (none) |
| Git repo created, pushed to GitHub (`main`) | ✅ | (none) |
| Monorepo folders `apps/`, `services/`, `docs/` + `.gitignore` | ✅ committed | [00 Stack overview](docs/lessons/00-stack-overview.md) |
| `docker-compose.yml` with Postgres 17 + Redis 7 | ✅ committed | [01 Docker and Compose](docs/lessons/01-docker-compose.md) |
| `nest new api` in `apps/api` (port 3001) | ✅ committed | [02 First NestJS project](docs/lessons/02-nest-first-project.md) |
| `@nestjs/config` + Zod env validation, `.env.example` | ✅ committed | [03 Config and env validation](docs/lessons/03-config-and-env-validation.md) |
| Prisma 7.10.1 init, `PrismaModule` + `PrismaService` (global) | ✅ committed | [04 Prisma setup](docs/lessons/04-prisma-setup.md) |
| `GET /api/health` (`HealthModule`, 503 when Postgres is down) | ✅ committed | [05 Health endpoint](docs/lessons/05-health-endpoint.md) |
| oxlint + Prettier clean, root `.gitattributes` (LF everywhere), `format:check` script | ✅ committed (Phase 0 done) | [06 Lint, format, line endings](docs/lessons/06-lint-and-format.md) |
| `@medplum/fhirtypes` `^5.2.20` installed (devDependency), FHIR_GUIDE says `import type` | ✅ committed | [07 FHIR resources and fhirtypes](docs/lessons/07-fhir-resources-and-fhirtypes.md) |
| `fhir/common` helpers `buildMeta()`, `buildBundle()`, `parseReference()` (plain functions + 19 unit tests); FHIR_GUIDE: absolute `fullUrl` | ✅ committed | [08 FHIR common helpers](docs/lessons/08-fhir-common-helpers.md) |
| `FhirExceptionFilter` (global via `APP_FILTER`, `/fhir/*` only) + `buildOperationOutcome()`; 2 new e2e tests | ✅ committed | [09 Exception filters](docs/lessons/09-exception-filters.md) |
| `FhirContentTypeInterceptor` (global via `APP_INTERCEPTOR`), shared `isFhirPath()`, e2e with a test-only `/fhir/Test` controller | ✅ committed | [10 Interceptors](docs/lessons/10-interceptors.md) |
| `Patient` Prisma model (JSONB + search columns), first migration `20261216074615_add_patient` applied | ✅ committed | [11 Prisma migrations](docs/lessons/11-prisma-migrations.md) |
| `toFhirPatient()` / `toPatientData()` in `fhir/patient/patient.mapper.ts` (plain functions + 13 unit tests) | ✅ committed | [12 Patient mapper](docs/lessons/12-patient-mapper.md) |
| `PatientService` (`create`, `findById`, `update` with atomic `versionId` increment, P2025 → 404) + `PatientModule` (imported by `AppModule`), 6 unit tests, checked against the real DB | ✅ committed | [13 PatientService](docs/lessons/13-patient-service.md) |
| `PatientController`: `POST` (201 + `Location`), `GET /:id`, `PUT /:id` (id rule); `ParseUUIDPipe`; `application/fhir+json` body-parser middleware; `FHIR_BASE_URL` env; `express` as direct dependency; 7 unit + 9 e2e tests | ✅ **not committed yet** (see section 3) | [14 PatientController](docs/lessons/14-patient-controller.md) |
| Search parsing: `fhir/common/search-params.ts` (AND/OR, string modes, date prefixes → `{gte, lt}`, paging) + `parsePatientSearch()`; FHIR_GUIDE search rules; 52 unit tests | ✅ **not committed yet** (see section 3) | [15 FHIR search params](docs/lessons/15-fhir-search-params.md) |
| `GET /fhir/Patient` search: `buildPatientWhere()` (`:exact` via JSONB `@>`, LIKE escaping), `buildSearchLinks()`, `PatientService.search()` (`$transaction`, stable order), controller `@Query()` → Bundle; 21 unit + 23 e2e tests | ✅ **not committed yet** (see section 3) | [16 Patient search](docs/lessons/16-patient-search.md) |

## 3. What's NOT done yet

### ⚠️ Uncommitted work (running list; Farhan commits at the end of the day)

Last commit: Lesson 13 (`PatientService`). Since then:

- **Lesson 14:** `PatientController` + unit and e2e tests, `PatientModule` registers the controller, FHIR JSON body-parser middleware in `AppModule`, `FHIR_BASE_URL` in `env.schema.ts` + `.env.example`, `express` added to `package.json`/lock, lesson 14 + docs.

- **Lesson 15:** search parameter parsing (`fhir/common/search-params.ts`, `fhir/patient/patient-search.ts`) + tests, FHIR_GUIDE search rules, lesson 15 + docs.
- **Lesson 16:** search query + route (`patient-where.ts`, `fhir/common/search-links.ts`, `search()` in service and controller), comma-only values now ignored in `search-params.ts`, search e2e, FHIR_GUIDE search rules (`:exact`, order), lesson 16 + docs. Roadmap: search ticked.

All checks passed after Lesson 16: `tsc`, lint, `format:check`, unit 163/163, e2e 39/39, build. `Patient` table empty after the e2e run.

End-of-day commit (if not done yet), from the repo root:

```bash
git status          # must NOT show apps/api/.env, src/generated/, .claude/ (all ignored)
git add -A
git commit -m "feat(patient): add Patient REST endpoints and search" \
  -m "- add PatientController: POST (201 + Location), GET by id, PUT (id rule)
- add ParseUUIDPipe on ids and application/fhir+json body parser middleware
- add FHIR_BASE_URL env var; declare express as a direct dependency
- add FHIR search parsing (AND/OR, string modes, date prefixes, paging)
- add GET /fhir/Patient search: Prisma where, JSONB :exact, LIKE escaping,
  transaction, stable order, self/next links
- add unit and e2e tests; add lessons 14-16 and update docs"
git push
```

Your own `.env` doesn't need `FHIR_BASE_URL` (the default is `http://localhost:3001/fhir`), but you can copy the line from `.env.example`.

### 📝 Homework (optional, before the next lesson)

1. [Lesson 16 "Try it yourself" + exercise](docs/lessons/16-patient-search.md#try-it-yourself): curl searches, remove `escapeLike` and watch tests fail, write the `@>` SQL yourself.
2. [Lesson 15 exercise](docs/lessons/15-fhir-search-params.md#exercise): predict a `PatientSearch` by hand, `gt1990-12-31`, why `lt` and not `lte`.
3. [Lesson 14 "Try it yourself" + exercise](docs/lessons/14-patient-controller.md#try-it-yourself): curl the endpoints, see what breaks without the middleware / `passthrough`.
4. [Lesson 13 exercise](docs/lessons/13-patient-service.md#exercise): versionId by hand in `psql`, the read-then-write race on paper, what happens without `throw error`.
5. [Lesson 12 exercise](docs/lessons/12-patient-mapper.md#exercise): duplicate names, UTC vs local date parsing, rewrite `toFhirPatient` from memory.
6. [Lesson 11 exercise](docs/lessons/11-prisma-migrations.md#exercise): open `prisma studio`, try a hand-written insert, make and undo a second migration.
7. Review the `fhir/common` folder end to end (Lessons 08–10). It's the base every FHIR module will use.
8. Still open: Lesson 12/11/10/09/08/07/06/05/04/03 exercises, Lesson 01 "Try it yourself", Lesson 02 `GET /ping`, and the **"What it is (my words)"** column in [docs/LEARNING_LOG.md](docs/LEARNING_LOG.md).

---

## 4. Next step in detail: Lesson 17, Swagger at `/docs`

Roadmap item: *Swagger set up at `/docs`* (last Phase 1 item)

- Install `@nestjs/swagger` (use `npx npm@11 install`), set up `SwaggerModule` in `main.ts` at `/docs`.
- Decide how to describe FHIR bodies: we use `@medplum/fhirtypes` interfaces (no runtime classes), so Swagger can't see them automatically. Options: `@ApiBody`/`@ApiResponse` with hand-written example JSON, or link to the official FHIR OpenAPI for Patient. Keep it simple and readable.
- `@ApiTags('Patient')`, `@ApiParam`, `@ApiQuery` for the search params, responses 200/201/400/404 with OperationOutcome examples.
- Check: `/docs` must not be under `/fhir` (or the FHIR filter/interceptor would apply) and must not break e2e tests.

Concepts: OpenAPI, `@nestjs/swagger` decorators, `DocumentBuilder`, why interfaces don't show up (types erased at runtime, same reason as `@Body() body: unknown`). After that Phase 1 is done; consider body validation (DTOs + `ValidationPipe`, listed under Phase 1 "Learn") before Phase 2.

## 5. Decisions made so far (and why)

| Decision | Where recorded |
|---|---|
| Keep NestJS 12 defaults: **Vitest** (not Jest), **oxlint** (not ESLint), **ESM** | [ADR-009](docs/DECISIONS.md) |
| Removed NestJS Observe, `@nestjs/mau`, `deploy` script and generated AI-agent files | ADR-009 |
| **Zod 4** for env validation, with our own `validateEnv()` function | [ADR-010](docs/DECISIONS.md) |
| **Prisma 7.10.1 pinned** (npm `latest` was an 8.0 RC), `pg` driver adapter, generated client git-ignored, `prisma init` agent files removed | [ADR-011](docs/DECISIONS.md) |
| No extra DB GUI (8 GB RAM): use `prisma studio` / `psql` in the container | (not recorded) |
| Root `.gitattributes` with `* text=auto eol=lf` (overrides Git for Windows `autocrlf`); nested `apps/api/.gitattributes` removed | [Lesson 06](docs/lessons/06-lint-and-format.md) |
| `@medplum/fhirtypes` as **devDependency**, always `import type`; ignore Medplum-only types | [ADR-004 update](docs/DECISIONS.md), [Lesson 07](docs/lessons/07-fhir-resources-and-fhirtypes.md) |
| `fhir/common` helpers are **plain functions** (no DI); `fullUrl` **absolute** (`baseUrl` passed in); `parseReference` returns `undefined`, caller decides 400 vs bug; only relative `Type/id` references | [Lesson 08](docs/lessons/08-fhir-common-helpers.md) |
| `FhirExceptionFilter` is **global** (`APP_FILTER`) and **path-based** (`/fhir` and `/fhir/...`), delegates other paths to `super.catch()`; 500s hide details and are logged | [Lesson 09](docs/lessons/09-exception-filters.md) |
| `FhirContentTypeInterceptor` is **global** (`APP_INTERCEPTOR`), same `isFhirPath()` as the filter; always FHIR JSON (`Accept`/`_format` ignored) | [Lesson 10](docs/lessons/10-interceptors.md) |
| `Patient` table: `@db.Uuid` id, `resource` JSONB **without** id/meta, `family`/`given` hold **all** names space-separated, index only on `birthDate` (pg_trgm later if needed), no `telecom` column yet | [Lesson 11](docs/lessons/11-prisma-migrations.md), [DATA_MODEL.md](docs/DATA_MODEL.md) |
| Mapper = **plain functions** `toFhirPatient`/`toPatientData`; FHIR JSON is the source of truth, search columns are lossy copies (never read back); client `id`/`meta` dropped; partial dates stored as start of period (UTC) | [Lesson 12](docs/lessons/12-patient-mapper.md) |
| `PatientService.update` = **one atomic `update`** with `versionId: { increment: 1 }`, P2025 → `NotFoundException`, other errors rethrown; PUT is a full replace; **no update-as-create** (server assigns ids); `PatientModule` exports the service (Auth needs it in Phase 2) | [Lesson 13](docs/lessons/13-patient-service.md) |
| `PatientController` thin: `@Body() body: unknown` + minimal `resourceType` check (DTOs later); PUT body `id` must match URL (else 400); no ETag yet; `Location` absolute from **`FHIR_BASE_URL`** env (not the `Host` header); body parser for `application/fhir+json` as **module middleware** under `fhir/*path`; `express` declared as a direct dependency | [Lesson 14](docs/lessons/14-patient-controller.md) |
| Search: FHIR string default = **start of any word** (spec's starts-with, applied per word because columns hold all names), `:contains`, `:exact`; **unknown params ignored** (lenient) and left out of `self`; bad known values → 400; `_count` capped at 100 (not an error), `_count=0` allowed; dates only `YYYY[-MM[-DD]]` with `eq/gt/lt/ge/le`; non-UUID `_id` → 400; `telecom` not supported yet | [Lesson 15](docs/lessons/15-fhir-search-params.md), [FHIR_GUIDE](docs/FHIR_GUIDE.md) |
| Search query: `:exact` via **JSONB containment** on `resource.name` (not the joined columns); **`escapeLike`** for `%`/`_` (Prisma doesn't escape them); comma-only values ignored (empty `OR` = no rows); `count` + `findMany` in one array `$transaction`; stable order `family, given, id`; `self` from applied params only, `next` only when more results | [Lesson 16](docs/lessons/16-patient-search.md) |
| Health check hand-written (no `@nestjs/terminus`); full path `api/health` on the controller, **no global prefix** (FHIR stays under `/fhir`) | [Lesson 05](docs/lessons/05-health-endpoint.md) |
| API runs on **3001** (Next.js will use 3000); default now lives in `env.schema.ts` | `apps/api/src/config/env.schema.ts` |
| Ports bound to `127.0.0.1` only | `docker-compose.yml` |
| Redis `maxmemory-policy noeviction` (BullMQ needs it) | `docker-compose.yml` |
| `.claude/` stays local (in `.git/info/exclude`, not `.gitignore`) | (not recorded) |
| No Claude co-author lines in commits | (not recorded) |

## 6. Gotchas to remember

- **npm 10 crashes** when adding packages to this project (`Cannot read properties of null (reading 'edgesOut')`). Use `npx npm@11 install <pkg>` (that's what we did for `@nestjs/config`, `zod` and Prisma), or upgrade once with `npm install -g npm@11`.
- **Prisma 7, not 6.** Tutorials with `url = env("DATABASE_URL")` in `schema.prisma` or `prisma-client-js` are old. Ours: URL in `prisma.config.ts` + driver adapter. After editing `schema.prisma`, run `npx prisma generate`.
- **Don't run `npm install prisma@latest`.** `latest` is currently an 8.0 release candidate. Upgrade all three Prisma packages together, on purpose.
- **Line endings:** the repo forces LF (`.gitattributes`). If Prettier flags a file you just created, it's probably CRLF from VS Code: switch it to LF in the status bar, or run `npm run format`.
- **e2e tests need Docker running** now (they connect to Postgres).
- **Watch mode doesn't watch `.env`.** After editing `.env`, stop `start:dev` (`Ctrl+C`) and start it again.
- **Zod 4, not Zod 3.** Tutorials often show `z.string().url()` and `error.format()`; in Zod 4 it's `z.url()` and `z.prettifyError(error)`.
- **ESM imports end in `.js`** even in `.ts` files: `import { AppService } from './app.service.js'`. Forgetting it gives "Cannot find module".
- **Types are compile-time only.** A body typed `Patient` is still whatever the client sent; validation comes with DTOs later.
- **npm 11 `install-scripts ... allowScripts` warning** about Prisma packages: harmless for now (Prisma's scripts already ran on first install).
- **Errors on `/fhir/*` are OperationOutcome, errors on `/api/*` are Nest JSON.** Both come from one global filter (Lesson 09). Unexpected errors show up in the terminal log, not in the response.
- **Testing `/fhir` behaviour before real FHIR controllers exist:** add a test-only controller in the e2e testing module (see `test/fhir-common.e2e-spec.ts`).
- **Prisma 7: `migrate dev` does not run `generate`.** After a migration, run `npx prisma generate`, or TypeScript won't know the new model.
- **Table names are quoted in `psql`:** `select * from "Patient";`.
- **Vitest, not Jest:** `vi.fn()`, `vi.spyOn()`. Most tutorials online still show Jest, so translate `jest.` → `vi.`.
- **Port 5432 already in use?** Something else (a local Postgres) is running. Stop it, or change the left side of the port mapping in `docker-compose.yml`.
- **Prisma "not found" differs by method:** `findUnique` returns `null`, `update` throws P2025. A malformed UUID throws P2007 (a 500 until `ParseUUIDPipe` is in place).
- **FHIR clients send `application/fhir+json`:** parsed by the middleware in `AppModule`. In PowerShell, use `curl.exe` (plain `curl` is an alias for `Invoke-WebRequest`).
- **`@Res()` needs `{ passthrough: true }`** if you still want Nest to send your return value.
- **The e2e suite writes to the dev database** (and deletes its own rows afterwards).
- **JavaScript dates:** `Date.UTC(50, 0, 1)` is 1950, and `new Date(Date.UTC(1990, 1, 30))` is quietly March 2. Use `utcDate()` in `search-params.ts`.
- **Prisma `contains`/`startsWith` don't escape `%` and `_`:** use `escapeLike()` (in `patient-where.ts`) for user text.
- **`OR: []` matches nothing, `AND: []` matches everything** in Prisma.
- **Two `Patient` types** (Prisma row vs FHIR resource): always import them with aliases, `PatientRow` and `FhirPatient`.
- `docker compose down -v` **deletes your database**. Plain `down` doesn't.
