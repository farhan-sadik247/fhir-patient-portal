# Handoff: where we stopped

**Last session:** 2026-12-16
**Current phase:** Phase 1 (Patient module)
**Next step:** `PatientController`: `POST`/`GET`/`PUT /fhir/Patient` routes + e2e tests (Lesson 14)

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
| `PatientService` (`create`, `findById`, `update` with atomic `versionId` increment, P2025 → 404) + `PatientModule` (imported by `AppModule`), 6 unit tests, checked against the real DB | ✅ **not committed yet** (see section 3) | [13 PatientService](docs/lessons/13-patient-service.md) |

## 3. What's NOT done yet

### ⚠️ Uncommitted work: Lesson 13 (review, then commit yourself)

New since the Lesson 12 commit: `PatientService`, `PatientModule`, the `AppModule` import, lesson 13 and doc updates. All checks passed: `tsc`, lint, `format:check`, unit 83/83, e2e 7/7, build.

```bash
# from the repo root
git status          # expect: apps/api/src/app.module.ts, apps/api/src/fhir/patient/, docs/, HANDOFF.md
git add -A
git commit -m "feat(patient): add PatientService with create, read and update" \
  -m "- add PatientService (atomic versionId increment, P2025 -> 404)
- add PatientModule and import it in AppModule
- add lesson 13 and update docs"
git push
```

### 📝 Homework (optional, before the next lesson)

1. [Lesson 13 exercise](docs/lessons/13-patient-service.md#exercise): versionId by hand in `psql`, the read-then-write race on paper, what happens without `throw error`.
2. [Lesson 12 exercise](docs/lessons/12-patient-mapper.md#exercise): duplicate names, UTC vs local date parsing, rewrite `toFhirPatient` from memory.
3. [Lesson 11 exercise](docs/lessons/11-prisma-migrations.md#exercise): open `prisma studio`, try a hand-written insert, make and undo a second migration.
4. Review the `fhir/common` folder end to end (Lessons 08–10). It's the base every FHIR module will use.
5. Still open: Lesson 12/11/10/09/08/07/06/05/04/03 exercises, Lesson 01 "Try it yourself", Lesson 02 `GET /ping`, and the **"What it is (my words)"** column in [docs/LEARNING_LOG.md](docs/LEARNING_LOG.md).

---

## 4. Next step in detail: Lesson 14, `PatientController`

Roadmap item: *`POST /fhir/Patient`, `GET /fhir/Patient/:id`, `PUT /fhir/Patient/:id`* (service done in Lesson 13; this finishes it and ticks the box)

- `@Controller('fhir/Patient')` in `PatientModule`, calling `PatientService`.
- `ParseUUIDPipe` on `:id`: today `findById('xyz')` reaches Postgres as Prisma **P2007 → 500**; the pipe makes it a 400 OperationOutcome before the service runs.
- POST → **201** + `Location: <base>/fhir/Patient/<id>/_history/1` header.
- PUT: body `id` must equal the URL `id` (FHIR rule) → else 400.
- e2e tests against the real DB (clean up created rows), checking status, `Content-Type: application/fhir+json` and OperationOutcome errors.

Concepts: **pipes** (`ParseUUIDPipe`), `@Param`/`@Body`, `@HttpCode`, `@Res({ passthrough: true })` or `@Header` for `Location`, FHIR `_history` URLs. Body validation (DTOs + `ValidationPipe`) comes after that.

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
- **Two `Patient` types** (Prisma row vs FHIR resource): always import them with aliases, `PatientRow` and `FhirPatient`.
- `docker compose down -v` **deletes your database**. Plain `down` doesn't.
