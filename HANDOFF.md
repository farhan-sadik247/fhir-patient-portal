# Handoff: where we stopped

**Last session:** 2026-12-15
**Current phase:** Phase 0 (Setup)
**Next step:** `GET /api/health` (Lesson 5)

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
| `@nestjs/config` + Zod env validation, `.env.example` | ✅ **not committed yet** | [03 Config and env validation](docs/lessons/03-config-and-env-validation.md) |
| Prisma 7.10.1 init, `PrismaModule` + `PrismaService` (global) | ✅ **not committed yet** | [04 Prisma setup](docs/lessons/04-prisma-setup.md) |

## 3. What's NOT done yet

### ⚠️ Uncommitted work: two lessons, review then commit yourself

Lessons 03 and 04 are both uncommitted. Some files (`package.json`, `package-lock.json`, `app.module.ts`, `main.ts`) contain changes from **both** lessons, so a clean split per lesson isn't possible without `git add -p`. Simplest is one commit for the API and one for the docs:

```bash
git status          # .env and src/generated/ must NOT appear

git add .gitignore apps/api
git commit -m "feat(api): add env validation and prisma module"

git add docs HANDOFF.md
git commit -m "docs: add lessons 03-04, ADR-010 and ADR-011"

git push
```

(Want two API commits? `git add -p apps/api/src/main.ts` lets you pick hunks. Optional practice.)

### 📝 Homework (optional, before the next lesson)

1. Review the code from Lessons 03 and 04. Ask about anything unclear.
2. [Lesson 04 exercise](docs/lessons/04-prisma-setup.md#exercise): stop Postgres and watch fail-fast, see the shutdown hook, `psql` into the container.
3. [Lesson 03 exercise](docs/lessons/03-config-and-env-validation.md#exercise): break `.env` on purpose, add `NODE_ENV`.
4. Still open: Lesson 01 "Try it yourself", Lesson 02 `GET /ping`, and the **"What it is (my words)"** column in [docs/LEARNING_LOG.md](docs/LEARNING_LOG.md).

---

## 4. Next step in detail: Lesson 5, `GET /api/health`

Roadmap item: *`GET /api/health`*

What we'll do (decide the details in the lesson):
- A `HealthModule` with a controller at `/api/health` that returns `{ status: 'ok', database: 'up' }`. It answers 503 when Postgres is down (checked with `SELECT 1` through `PrismaService`).
- Choose: hand-written (simple, good for learning) or `@nestjs/terminus` (Nest's official health-check package).
- Probably `app.setGlobalPrefix()` thinking: FHIR routes live under `/fhir`, everything else under `/api` (see CLAUDE.md conventions).
- Unit test with a mocked `PrismaService`, e2e test for the route.

Concepts you'll learn: **feature module** (your first one, made with `nest g module/controller/service`), **injecting a global provider**, **HTTP status codes and exceptions** (`ServiceUnavailableException`), **route prefixes**.

Then: oxlint + Prettier (fix CRLF line endings with `.gitattributes`), first "Phase 0 done" commit.

---

## 5. Decisions made so far (and why)

| Decision | Where recorded |
|---|---|
| Keep NestJS 12 defaults: **Vitest** (not Jest), **oxlint** (not ESLint), **ESM** | [ADR-009](docs/DECISIONS.md) |
| Removed NestJS Observe, `@nestjs/mau`, `deploy` script and generated AI-agent files | ADR-009 |
| **Zod 4** for env validation, with our own `validateEnv()` function | [ADR-010](docs/DECISIONS.md) |
| **Prisma 7.10.1 pinned** (npm `latest` was an 8.0 RC), `pg` driver adapter, generated client git-ignored, `prisma init` agent files removed | [ADR-011](docs/DECISIONS.md) |
| No extra DB GUI (8 GB RAM): use `prisma studio` / `psql` in the container | (not recorded) |
| API runs on **3001** (Next.js will use 3000); default now lives in `env.schema.ts` | `apps/api/src/config/env.schema.ts` |
| Ports bound to `127.0.0.1` only | `docker-compose.yml` |
| Redis `maxmemory-policy noeviction` (BullMQ needs it) | `docker-compose.yml` |
| `.claude/` stays local (in `.git/info/exclude`, not `.gitignore`) | (not recorded) |
| No Claude co-author lines in commits | (not recorded) |

## 6. Gotchas to remember

- **npm 10 crashes** when adding packages to this project (`Cannot read properties of null (reading 'edgesOut')`). Use `npx npm@11 install <pkg>` (that's what we did for `@nestjs/config`, `zod` and Prisma), or upgrade once with `npm install -g npm@11`.
- **Prisma 7, not 6.** Tutorials with `url = env("DATABASE_URL")` in `schema.prisma` or `prisma-client-js` are old. Ours: URL in `prisma.config.ts` + driver adapter. After editing `schema.prisma`, run `npx prisma generate`.
- **Don't run `npm install prisma@latest`.** `latest` is currently an 8.0 release candidate. Upgrade all three Prisma packages together, on purpose.
- **Prettier flags 3 Lesson-02 files** (CRLF line endings). Fix planned in the oxlint + Prettier step.
- **e2e tests need Docker running** now (they connect to Postgres).
- **Watch mode doesn't watch `.env`.** After editing `.env`, stop `start:dev` (`Ctrl+C`) and start it again.
- **Zod 4, not Zod 3.** Tutorials often show `z.string().url()` and `error.format()`; in Zod 4 it's `z.url()` and `z.prettifyError(error)`.
- **ESM imports end in `.js`** even in `.ts` files: `import { AppService } from './app.service.js'`. Forgetting it gives "Cannot find module".
- **Vitest, not Jest:** `vi.fn()`, `vi.spyOn()`. Most tutorials online still show Jest, so translate `jest.` → `vi.`.
- **Port 5432 already in use?** Something else (a local Postgres) is running. Stop it, or change the left side of the port mapping in `docker-compose.yml`.
- `docker compose down -v` **deletes your database**. Plain `down` doesn't.
