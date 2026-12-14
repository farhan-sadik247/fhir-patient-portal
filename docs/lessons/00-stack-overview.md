# Lesson 00: Stack overview and monorepo layout

**Date:** 2026-12-14
**Roadmap step:** Create monorepo folders (`apps/`, `services/`, `docs/`)
**Files:** [`.gitignore`](../../.gitignore), `services/.gitkeep`

---

## 1. What each tool in the stack is for

| Tool | What it is | Compare with what you know |
|---|---|---|
| **NestJS** | A framework for building backend servers in TypeScript. It forces a structure: each feature is a *module* with a *controller* (URLs) and a *service* (logic). | Very close to **Angular**: modules, decorators, DI, services, guards, interceptors, pipes. But for HTTP servers instead of UIs. |
| **PostgreSQL** | A relational database: tables with strict columns, SQL queries, transactions. | Where data lives permanently. |
| **Prisma** | A TypeScript ORM: you describe tables in `schema.prisma` and query with `prisma.patient.findMany()` instead of raw SQL. It generates types from the schema. | Like using Prisma in a Next.js app. |
| **Redis** | A very fast database that keeps data **in memory** (RAM). Key-value: `SET key value`, `GET key`. Used for caches, sessions and **queues**. | No direct equivalent. Think of a shared `Map` that several processes can reach over the network. |
| **BullMQ** | A Node library that builds **job queues** on top of Redis. One part of the app *adds* jobs ("send reminder at 08:00"); a *worker* picks them up and runs them, with retries and delays. | Like a to-do list that a separate worker keeps checking and processing. Moves slow work out of the HTTP request. |
| **FastAPI** | A Python framework for HTTP APIs. Uses type hints and **Pydantic** models to validate requests automatically. | Like Flask, but with automatic validation and OpenAPI docs. |
| **Docker** | Runs software in isolated *containers*, so you don't install Postgres/Redis on Windows directly. | No equivalent. "Apps in boxes." |
| **Docker Compose** | One YAML file that describes several containers and starts them all with one command. | Like an npm script that starts all your services. |
| **FHIR R4** | A healthcare **data standard**: defines JSON shapes ("resources") like `Patient`, `Appointment`, `Observation`, and REST rules for them. | Like a strict, agreed-upon API contract that all health systems understand. |

## 2. Monorepo

A **monorepo** is one Git repository that holds several separate apps.

```
fhir-patient-portal/
├── apps/
│   ├── api/        # NestJS (has its own package.json)
│   └── web/        # Next.js (later)
├── services/
│   └── insights/   # FastAPI (Phase 5, has its own requirements)
├── docs/
└── docker-compose.yml
```

**Two kinds of monorepo:**

1. **Tool-managed** (Nx, Turborepo, Nest's own monorepo mode, Angular CLI workspaces with `projects/`): one tool knows about all apps, can share `node_modules` and code.
2. **Folder-based** (what we use): each app is independent, with its own dependencies. Simple, and works across languages (TypeScript + Python).

We picked folder-based because only one app is NestJS, and one is Python. Nest's monorepo mode (https://docs.nestjs.com/cli/monorepo) is only for several Nest apps.

**Why a monorepo at all?** One place for docs, one `docker-compose.yml`, one GitHub repo to show on a CV, and changes across API + frontend can be one commit.

## 3. `.gitkeep`

Git tracks **files**, not folders. An empty folder is invisible to Git and won't be pushed. The convention is to put an empty file named `.gitkeep` inside. The name isn't special to Git; it's just a convention everyone recognizes. Delete it once the folder has real files (we deleted `apps/.gitkeep` after `apps/api` existed).

## 4. `.gitignore`

Lists files Git should never track. Key patterns in ours:

| Pattern | Meaning |
|---|---|
| `node_modules/` | Trailing `/` = folders only. No leading `/` = matches at **any depth** (`apps/api/node_modules` too). |
| `.env` and `.env.*` | Ignore every env file (they hold secrets)... |
| `!.env.example` | ...except this one. `!` re-includes a file. **Order matters**: a `!` rule only works after the rule that excluded it. |
| `.vscode/*` + `!.vscode/extensions.json` | Ignore personal editor settings, but allow a shared list of recommended extensions. |
| `*.tsbuildinfo` | TypeScript's incremental-build cache. Generated, so never committed. |

**Local-only ignores:** `.git/info/exclude` works exactly like `.gitignore` but is **not pushed**. We put `.claude/` there, so the public repo doesn't even mention it.

## Check yourself

1. Why do we not use Nest's built-in monorepo mode?
2. What's the difference between `node_modules` and `node_modules/` in `.gitignore`?
3. You add `!.env.example` *above* `.env.*`. What happens?
4. Where would you put an ignore rule that only applies on your machine?
5. In one sentence each: what are Redis and BullMQ for in this project?
