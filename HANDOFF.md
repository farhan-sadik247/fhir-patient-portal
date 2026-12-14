# Handoff: where we stopped

**Last session:** 2026-12-14
**Current phase:** Phase 0 (Setup)
**Next step:** `@nestjs/config` with env validation, `.env.example` (Lesson 3)

Read this first, then say to Claude: **"/next-step"** (or "continue from HANDOFF.md").

---

## 1. Start of day checklist

```bash
# 1. Open Docker Desktop and wait until it says "running"

# 2. Start the database and Redis (from the repo root)
docker compose up -d
docker compose ps            # both should say (healthy)

# 3. Start the API in watch mode
cd apps/api
npm run start:dev            # http://localhost:3001 → "Hello World!"
```

End of day: `docker compose down` (keeps your data).

---

## 2. What's done

| Step | Status | Lesson notes |
|---|---|---|
| Docs cleaned up and moved to the repo root | ✅ | — |
| Git repo created, pushed to GitHub (`main`) | ✅ | — |
| Monorepo folders `apps/`, `services/`, `docs/` + `.gitignore` | ✅ | [00 Stack overview](docs/lessons/00-stack-overview.md) |
| `docker-compose.yml` with Postgres 17 + Redis 7 | ✅ running, healthy | [01 Docker and Compose](docs/lessons/01-docker-compose.md) |
| `nest new api` in `apps/api` (port 3001, build/tests/lint pass) | ✅ | [02 First NestJS project](docs/lessons/02-nest-first-project.md) |

## 3. What's NOT done yet

### ⚠️ Uncommitted work: review it, then commit it yourself

```
 M CLAUDE.md               (Vitest/ESM notes, stack line)
 M docs/DECISIONS.md       (ADR-009)
 M docs/LEARNING_LOG.md    (9 new rows, "my words" column empty for you)
 M docs/ROADMAP.md         (3 items ticked)
?? .gitignore
?? apps/api/               (NestJS project)
?? docker-compose.yml
?? services/.gitkeep
?? HANDOFF.md, docs/lessons/
```

Suggested commits (Conventional Commits):

```bash
git add .gitignore services/.gitkeep
git commit -m "chore: add monorepo folders and gitignore"

git add docker-compose.yml
git commit -m "chore: add docker compose for postgres and redis"

git add apps/api
git commit -m "feat(api): scaffold NestJS app on port 3001"

git add CLAUDE.md docs HANDOFF.md
git commit -m "docs: record NestJS 12 decisions and lesson notes"

git push
```

Before committing, check `git status`: `node_modules/`, `dist/`, `*.tsbuildinfo`, `.env` and `.claude/` must **not** appear.

### 📝 Homework (optional, before the next lesson)

1. Do the **"Try it yourself"** part of [Lesson 01](docs/lessons/01-docker-compose.md#try-it-yourself) (`psql`, `redis-cli`, data surviving `down`).
2. Do the **`GET /ping` exercise** in [Lesson 02](docs/lessons/02-nest-first-project.md#exercise).
3. Fill in the **"What it is (my words)"** column in [docs/LEARNING_LOG.md](docs/LEARNING_LOG.md).

---

## 4. Next step in detail: Lesson 3, `@nestjs/config`

Roadmap item: *`@nestjs/config` with env validation, `.env.example`*

What we'll do:
- Install `@nestjs/config` (and a validation library: Zod or Joi, decide in the lesson).
- `ConfigModule.forRoot({ isGlobal: true, validate })` in `AppModule`.
- Create `apps/api/.env` (git-ignored) and `apps/api/.env.example` (committed) with `PORT`, `DATABASE_URL`, `REDIS_HOST`, `REDIS_PORT` (values from [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)).
- Make the app **refuse to start** if `DATABASE_URL` is missing.
- Read `PORT` through `ConfigService` in `main.ts`.

Concepts you'll learn: **dynamic modules** (`forRoot()`), **global modules**, `ConfigService` injection, fail-fast config validation.
📝 Revision boxes planned: TypeScript generics (`configService.get<number>()`), type inference from a schema.

Then: Prisma init + `PrismaModule`/`PrismaService` → `GET /api/health` → lint/format + commit.

---

## 5. Decisions made so far (and why)

| Decision | Where recorded |
|---|---|
| Keep NestJS 12 defaults: **Vitest** (not Jest), **oxlint** (not ESLint), **ESM** | [ADR-009](docs/DECISIONS.md) |
| Removed NestJS Observe, `@nestjs/mau`, `deploy` script and generated AI-agent files | ADR-009 |
| API runs on **3001** (Next.js will use 3000) | `apps/api/src/main.ts` |
| Ports bound to `127.0.0.1` only | `docker-compose.yml` |
| Redis `maxmemory-policy noeviction` (BullMQ needs it) | `docker-compose.yml` |
| `.claude/` stays local (in `.git/info/exclude`, not `.gitignore`) | — |
| No Claude co-author lines in commits | — |

## 6. Gotchas to remember

- **npm 10 crashes** on a fresh install of this project (`Cannot read properties of null (reading 'edgesOut')`). It's an npm bug. Installing from the existing `package-lock.json` works. If it happens again: `npx npm@11 install`, or upgrade with `npm install -g npm@11`.
- **ESM imports end in `.js`** even in `.ts` files: `import { AppService } from './app.service.js'`. Forgetting it gives "Cannot find module".
- **Vitest, not Jest:** `vi.fn()`, `vi.spyOn()`. Most tutorials online still show Jest, so translate `jest.` → `vi.`.
- **Port 5432 already in use?** Something else (a local Postgres) is running. Stop it, or change the left side of the port mapping in `docker-compose.yml`.
- `docker compose down -v` **deletes your database**. Plain `down` doesn't.
