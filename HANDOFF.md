# Handoff: where we stopped

**Last session:** 2026-12-16
**Current phase:** Phase 1 (Patient module). Phase 0 is done once you commit Lesson 06.
**Next step:** install `@medplum/fhirtypes`, first look at FHIR resource types (Lesson 7)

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
| oxlint + Prettier clean, root `.gitattributes` (LF everywhere), `format:check` script | ✅ **not committed yet** | [06 Lint, format, line endings](docs/lessons/06-lint-and-format.md) |

## 3. What's NOT done yet

### ⚠️ Uncommitted work: Lesson 06, review then commit yourself ("Phase 0 done")

```bash
git status          # expect: .gitattributes (new), apps/api/.gitattributes (deleted),
                    # apps/api/package.json, docs/..., HANDOFF.md

git add .gitattributes apps/api
git commit -m "chore: enforce LF line endings and add format:check script"

git add docs HANDOFF.md
git commit -m "docs: add lesson 06 (lint, format, line endings)"
git push
```

That push closes Phase 0.

### 📝 Homework (optional, before the next lesson)

1. [Lesson 06 exercise](docs/lessons/06-lint-and-format.md#exercise): break the lint, break the format, read `git ls-files --eol`, turn on format-on-save.
2. Set VS Code to LF for new files: click `CRLF` in the status bar → `LF`, or `"files.eol": "\n"` in settings.
3. Still open: Lesson 05 exercise (see the 503), Lesson 03/04 exercises, Lesson 01 "Try it yourself", Lesson 02 `GET /ping`, and the **"What it is (my words)"** column in [docs/LEARNING_LOG.md](docs/LEARNING_LOG.md).

---

## 4. Next step in detail: Lesson 7, `@medplum/fhirtypes` (Phase 1 starts)

Roadmap item: *`@medplum/fhirtypes` installed*

What we'll do:
- Read what a FHIR **resource** is (`resourceType`, `id`, `meta`) using `Patient` as the example ([hl7.org/fhir/R4/patient.html](https://hl7.org/fhir/R4/patient.html), [docs/FHIR_GUIDE.md](docs/FHIR_GUIDE.md)).
- Install `@medplum/fhirtypes` (with `npx npm@11 install`, see Gotchas). It contains TypeScript types only, no runtime code.
- Use `import type { Patient } from '@medplum/fhirtypes'` and see what VS Code autocomplete gives you.
- Decide: `dependencies` or `devDependencies` for a types-only package.

Concepts: **FHIR resource**, **type-only imports**. After that: `fhir/common` helpers (`buildBundle()`, `buildMeta()`).

## 5. Decisions made so far (and why)

| Decision | Where recorded |
|---|---|
| Keep NestJS 12 defaults: **Vitest** (not Jest), **oxlint** (not ESLint), **ESM** | [ADR-009](docs/DECISIONS.md) |
| Removed NestJS Observe, `@nestjs/mau`, `deploy` script and generated AI-agent files | ADR-009 |
| **Zod 4** for env validation, with our own `validateEnv()` function | [ADR-010](docs/DECISIONS.md) |
| **Prisma 7.10.1 pinned** (npm `latest` was an 8.0 RC), `pg` driver adapter, generated client git-ignored, `prisma init` agent files removed | [ADR-011](docs/DECISIONS.md) |
| No extra DB GUI (8 GB RAM): use `prisma studio` / `psql` in the container | (not recorded) |
| Root `.gitattributes` with `* text=auto eol=lf` (overrides Git for Windows `autocrlf`); nested `apps/api/.gitattributes` removed | [Lesson 06](docs/lessons/06-lint-and-format.md) |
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
- **Vitest, not Jest:** `vi.fn()`, `vi.spyOn()`. Most tutorials online still show Jest, so translate `jest.` → `vi.`.
- **Port 5432 already in use?** Something else (a local Postgres) is running. Stop it, or change the left side of the port mapping in `docker-compose.yml`.
- `docker compose down -v` **deletes your database**. Plain `down` doesn't.
