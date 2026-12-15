# Lesson 04: Prisma setup, PrismaService and lifecycle hooks

**Date:** 2026-12-15
**Roadmap step:** Prisma init, `PrismaModule` + `PrismaService` (global module)
**Files:** [`apps/api/prisma/`](../../apps/api/prisma) · [`prisma.config.ts`](../../apps/api/prisma.config.ts) · [`src/prisma/`](../../apps/api/src/prisma) · [`app.module.ts`](../../apps/api/src/app.module.ts) · [`main.ts`](../../apps/api/src/main.ts)
**Docs:** https://docs.nestjs.com/recipes/prisma · https://docs.nestjs.com/fundamentals/lifecycle-events · https://docs.nestjs.com/modules#global-modules · https://www.prisma.io/docs/orm/prisma-schema/overview · https://www.prisma.io/docs/orm/overview/databases/postgresql
**Decision:** [ADR-011](../DECISIONS.md) (why Prisma 7.10.1 pinned, driver adapter, generated client not committed)

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **ORM** | *Object-Relational Mapper.* Lets you read and write database rows as TypeScript objects (`prisma.patient.findMany()`) instead of writing SQL strings. | Like using a typed API client instead of raw `fetch` |
| **Prisma schema** (`schema.prisma`) | One file that describes your tables ("models"), columns and relations. The single source of truth for the database shape. | (none) |
| **Prisma CLI** (`prisma`) | Dev tool: `generate`, `migrate dev`, `studio`. Not used by the running app. | Angular CLI |
| **Prisma Client** | Code **generated** from your schema. A fully typed class with a property per model. | Like generated API types (OpenAPI codegen) |
| **Code generation** | A tool writes source code for you from a description. You never edit the output by hand. | `ng generate` (but re-run on every schema change) |
| **Migration** | A SQL file that changes the database (create table, add column). Prisma writes it from schema changes. Comes in Phase 1. | (none) |
| **Driver** | The low-level library that speaks Postgres's network protocol. We use `pg` (node-postgres). | (none) |
| **Driver adapter** | Prisma 7's bridge between Prisma Client and a driver (`@prisma/adapter-pg`). | (none) |
| **Lifecycle hook** | A method Nest calls at a fixed moment: startup, shutdown. | `ngOnInit`, `ngOnDestroy` |
| **`@Global()`** | Decorator that makes a module's **exported** providers injectable everywhere. | `providedIn: 'root'` |
| **Shutdown hooks** | Nest listens for `Ctrl+C` / `SIGTERM` and runs `onModuleDestroy` before exiting. Off by default. | (none) |
| **Error `cause`** | A standard JS option: `new Error(msg, { cause: original })` wraps one error in another, keeping both. | Same in any JS |

## 2. How the pieces fit

```
                    DEVELOPMENT TIME (you run these)                 RUN TIME (the app)
┌────────────────────────────────────────────────┐     ┌─────────────────────────────────────────┐
│ prisma/schema.prisma   ← you edit this         │     │ AppModule                               │
│        │                                       │     │   ├─ ConfigModule (global)              │
│        │ npx prisma generate                   │     │   └─ PrismaModule (global)              │
│        ▼                                       │     │        └─ PrismaService                 │
│ src/generated/prisma/  ← typed client (ignored)│────►│             extends PrismaClient        │
│                                                │     │             + PrismaPg adapter (pg)     │
│        │ npx prisma migrate dev  (Phase 1)     │     │                     │                   │
│        ▼                                       │     │                     ▼                   │
│ prisma/migrations/*.sql ─────────────────────────────────────────►  PostgreSQL (Docker :5432)  │
│                                                │     └─────────────────────────────────────────┘
│ prisma.config.ts: tells the CLI where things   │
│ are, and the DATABASE_URL (from .env)          │
└────────────────────────────────────────────────┘
```

Two separate readers of `DATABASE_URL`:
- The **CLI** reads it through `prisma.config.ts` (with `dotenv`).
- The **running app** reads it through `ConfigService`, already validated by Lesson 03's schema.

## 3. Installing

```bash
cd apps/api
npx npm@11 install --save-exact @prisma/client@7.10.1 @prisma/adapter-pg@7.10.1 dotenv
npx npm@11 install --save-exact -D prisma@7.10.1
```

| Package | Kind | Why |
|---|---|---|
| `prisma` | dev dependency | The CLI. Only needed while developing and building. |
| `@prisma/client` | dependency | The runtime that the generated client uses. |
| `@prisma/adapter-pg` | dependency | Driver adapter for Postgres (it brings in `pg`). |
| `dotenv` | dependency | Loads `.env` for `prisma.config.ts`. (`@nestjs/config` uses it internally, but we import it ourselves, so we list it.) |

**`--save-exact`** writes `"7.10.1"` instead of `"^7.10.1"` in `package.json`. Normally `^` is fine (it allows minor and patch updates). We pin here because of a **trap we found on npm today**:

```bash
$ npm view prisma dist-tags
  latest: '8.0.0-rc.43'      ← a release candidate (beta) is tagged "latest"
$ npm view @prisma/client dist-tags
  latest: '7.10.1'
```

A plain `npm install prisma @prisma/client` would install **two different major versions**, and they must always match. **Lesson:** "latest" on npm is just a label the publisher sets. It isn't always the stable version. Check `npm view <pkg> dist-tags` when something looks odd.

You'll also see Prisma print an "Update available 7.10.1 → 8.0.0-rc" box. That's the same RC. Ignore it.

### npm 11 blocks install scripts

```
npm warn install-scripts   @prisma/engines@7.10.1 (postinstall: node scripts/postinstall.js)
```

npm 11 no longer runs packages' install scripts unless you approve them. That's a security feature, because install scripts are a common way to sneak malware into dependencies. Prisma copes: the CLI **downloads its schema engine the first time it runs** (`node_modules/@prisma/engines/schema-engine-windows.exe`). We didn't need to approve anything.

## 4. `prisma init`, and what we removed

```bash
npx prisma init --datasource-provider postgresql --output ../src/generated/prisma
```

Like `nest new` in Lesson 02, it created more than we asked for. **Always read what a generator produced.**

| Created | What we did |
|---|---|
| `prisma/schema.prisma` | Kept, rewrote the comments |
| `prisma7.config.ts` | Renamed to `prisma.config.ts` (the name in the docs) |
| `.claude/skills`, `.windsurf/skills`, `.agents/skills`, `skills-lock.json` | **Deleted**: AI-agent instructions from Prisma; same reason as ADR-009 |
| `apps/api/.gitignore` | **Deleted**: the root `.gitignore` already covers it; we added the generated folder there |
| `.env` | Untouched; Prisma saw `DATABASE_URL` was already there |

It also suggested `npx prisma dev` (local) or `npx create-db` (cloud Postgres). We don't need either: **our Postgres runs in Docker** (Lesson 01).

## 5. Code walkthrough

### [`prisma/schema.prisma`](../../apps/api/prisma/schema.prisma)

```prisma
generator client {
  provider     = "prisma-client"
  output       = "../src/generated/prisma"
  moduleFormat = "esm"
}

datasource db {
  provider = "postgresql"
}

// Models (tables) come in Phase 1, starting with Patient.
```

- **`generator`**: what code to produce. `prisma-client` is Prisma 7's generator. It writes **plain TypeScript files** into `output`, and our build compiles them like our own code. (Older tutorials use `prisma-client-js`, which generated into `node_modules/.prisma`. That's the old way.)
- **`output`** is relative to the schema file: `prisma/../src/generated/prisma` = `src/generated/prisma`.
- **`moduleFormat = "esm"`**: generate `import`/`export` with `.js` extensions, matching our ESM project.
- **`datasource`**: which database type. **No `url` here** in Prisma 7. It moved to `prisma.config.ts` (for the CLI) and to the adapter (for the app).
- **No models yet.** The first one (`Patient`) comes in Phase 1 with the first migration.

### [`prisma.config.ts`](../../apps/api/prisma.config.ts): CLI settings

```ts
import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: env('DATABASE_URL') },
});
```

- Only the **CLI** reads this file. The running Nest app never does.
- `import 'dotenv/config'` is a **side-effect import**: it imports nothing by name, it just runs code (it loads `.env` into `process.env`). The Prisma 7 CLI doesn't load `.env` by itself anymore.
- `env('DATABASE_URL')` is like `process.env.DATABASE_URL`, but throws a clear error if it's missing.

### The generated client: `src/generated/prisma/` (git-ignored)

- Rebuilt with `npx prisma generate`. We added `"postinstall": "prisma generate"` to `package.json`, so it also runs after every `npm install`. A fresh clone works without an extra step.
- **Never edit these files.** They're overwritten every time.
- Git-ignored (root `.gitignore`), and excluded from Prettier (`.prettierignore`) and oxlint (`ignorePatterns` in `.oxlintrc.json`). Generated code doesn't follow our style rules, and it doesn't need to.

> **📝 Revision: `postinstall` and other npm lifecycle scripts**
> npm runs some script names automatically: `preinstall` / `install` / `postinstall` around `npm install`, `pretest` / `posttest` around `npm test`, and so on. Any `"preX"` / `"postX"` runs before or after `npm run X`.
> npm 11 blocks these scripts in **dependencies** (the warning above), but your **own project's** `postinstall` still runs.

### [`src/prisma/prisma.service.ts`](../../apps/api/src/prisma/prisma.service.ts): the database client as a Nest provider

```ts
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor(config: ConfigService<Env, true>) {
    const adapter = new PrismaPg({
      connectionString: config.get('DATABASE_URL', { infer: true }),
    });
    super({ adapter });
  }
  ...
}
```

**`extends PrismaClient`**: `PrismaService` **is** a Prisma client, with Nest features added. Later, `PatientService` injects it and calls `this.prisma.patient.findMany()` directly.

> **📝 Revision: `extends`, `super()` and `implements`**
> - `class A extends B`: A **inherits** everything from B (B is the *parent* or *base class*).
> - In A's constructor you **must** call `super(...)` (the parent's constructor) **before** using `this`. That's why we build the `adapter` in a local `const` first, then call `super({ adapter })`.
> - `implements OnModuleInit`: a **promise to TypeScript** that the class has an `onModuleInit()` method. It adds no code; it only makes the compiler check you didn't misspell the method. Angular: `implements OnInit`.
> - `extends` = get code from a class (one parent only). `implements` = match the shape of an interface (several allowed).

**Constructor injection.** `config: ConfigService<Env, true>` is filled in by Nest's injector: the same DI you saw in Lesson 02, plus the typed `ConfigService` from Lesson 03. Because `ConfigModule` is global, `PrismaModule` doesn't need to import it.

**`new Logger(PrismaService.name)`**: Nest's built-in logger. The name appears in brackets: `[PrismaService] Connected to PostgreSQL`. `PrismaService.name` is the string `"PrismaService"`, and it stays correct if you rename the class.

**The adapter.** In Prisma 7, Prisma Client doesn't open database connections itself. It hands queries to a **driver adapter**, here `PrismaPg`, which uses the standard `pg` library and its **connection pool** (a set of open connections that queries reuse, instead of opening a new one each time).

#### Lifecycle hooks

```ts
async onModuleInit(): Promise<void> {
  try {
    await this.$connect();
    await this.$queryRaw`SELECT 1`;
  } catch (error) {
    throw new Error(
      'Cannot connect to PostgreSQL. Is Docker running? Try `docker compose up -d` and check DATABASE_URL in .env.',
      { cause: error },
    );
  }
  this.logger.log('Connected to PostgreSQL');
}

async onModuleDestroy(): Promise<void> {
  await this.$disconnect();
  this.logger.log('Disconnected from PostgreSQL');
}
```

Order of events when the app starts and stops:

```
NestFactory.create(AppModule)
  1. create all providers (constructors run; PrismaService gets ConfigService)
  2. onModuleInit()          ← PrismaService connects here; Nest WAITS for the Promise
  3. onApplicationBootstrap()
app.listen(3001)             ← only now does the app accept HTTP requests

Ctrl+C (SIGINT) / SIGTERM, with enableShutdownHooks()
  4. onModuleDestroy()       ← PrismaService disconnects here
  5. beforeApplicationShutdown()
  6. onApplicationShutdown()
```

- Nest **awaits** async hooks. So the app never accepts a request before the database is ready.
- **Why `SELECT 1`?** With a driver adapter, `$connect()` may not open a real connection yet: the pool opens one on the first query. `SELECT 1` is the smallest possible query. It proves that the network, the password and the database name are all right. If not, it throws and the app refuses to start (**fail fast**, like Lesson 03).
- **`$queryRaw\`SELECT 1\``** is a **tagged template**: a function called with a template literal. Prisma uses this form so any `${values}` become safe SQL parameters, which protects against **SQL injection** (an attack where user input is run as SQL). More on raw SQL later; normally you'll use `prisma.patient.findMany()`.
- **Why wrap the error?** Without the `try/catch`, Node prints one line of source code from where the error was thrown, here a huge line of Prisma's minified code, and the useful `ECONNREFUSED` is buried at the bottom. Our error says **what to do**, and `{ cause: error }` keeps Prisma's original error attached under `[cause]` for debugging.
- **Never log `DATABASE_URL`**: it contains the password.

> **📝 Revision: `try / catch` with `async/await`, and `cause`**
> With `await`, a rejected Promise becomes a normal thrown error, so a plain `try/catch` catches it, just like synchronous code.
> `new Error(message, { cause })` (ES2022) chains errors: the new one explains the problem *for humans*; `cause` keeps the low-level details. Node prints both.

### [`src/prisma/prisma.module.ts`](../../apps/api/src/prisma/prisma.module.ts): the global module

```ts
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
```

- **`providers`**: Nest creates `PrismaService` (once).
- **`exports`**: other modules may inject it. A provider that isn't exported is **private** to its module, even with `@Global()`.
- **`@Global()`**: once `AppModule` imports `PrismaModule`, every module can inject `PrismaService` without `imports: [PrismaModule]`.
- Compare with Lesson 03: `ConfigModule.forRoot({ isGlobal: true })` is the same idea, set through an **option** of a dynamic module. `@Global()` is the decorator you put on **your own** module.
- When to go global: only for things almost every module needs (config, database). Feature modules (`PatientModule`) stay normal and are imported explicitly.

### [`app.module.ts`](../../apps/api/src/app.module.ts) and [`main.ts`](../../apps/api/src/main.ts)

```ts
imports: [ConfigModule.forRoot({...}), PrismaModule],
```

```ts
const app = await NestFactory.create(AppModule);
app.enableShutdownHooks();
```

- `ConfigModule` comes first by convention. Nest works out the order from dependencies anyway: `PrismaService` needs `ConfigService`, so config is ready first.
- **`enableShutdownHooks()`**: without it, `Ctrl+C` kills the process immediately and `onModuleDestroy` never runs. It's off by default because listening for OS signals has a small cost. With a database, we want a clean disconnect, so we turn it on.

### [`src/prisma/prisma.service.spec.ts`](../../apps/api/src/prisma/prisma.service.spec.ts): unit test

```ts
service = new PrismaService(config as unknown as ConfigService<Env, true>);
const connect = vi.spyOn(service, '$connect').mockResolvedValue();
const query = vi.spyOn(service, '$queryRaw').mockResolvedValue([]);
```

- A **unit test** shouldn't need a real database. Creating a `PrismaClient` doesn't connect yet, so building the service is safe.
- **`vi.spyOn(obj, 'method')`** replaces one method on an object with a fake we control. `.mockResolvedValue(x)` makes it return `Promise.resolve(x)`; `.mockRejectedValue(err)` makes it return a rejected Promise.
- **Fake `ConfigService`**: an object with only `get: vi.fn(...)`. `as unknown as ConfigService<...>` tells TypeScript "trust me". That's OK in tests, not in app code.
- The 4 tests check: the URL comes from `ConfigService`; init runs `$connect` + `$queryRaw`; a failing query turns into our clear error (with `cause`); destroy runs `$disconnect`.

> **📝 Revision: unit vs e2e test, again**
> Our **e2e** test (`test/app.e2e-spec.ts`) builds the real `AppModule`, so it now **connects to the real Postgres**. Docker must be running for `npm run test:e2e`. The **unit** tests don't need Docker.

## What we verified

- Unit tests 10/10 ✅ (4 new) · e2e 1/1 ✅ (with real Postgres) · lint ✅ · build ✅ · `prisma validate` ✅
- Real start: `LOG [PrismaService] Connected to PostgreSQL` ✅
- Your running `start:dev` reloaded and still answers `Hello World!` ✅
- **Fail fast** (pointing `DATABASE_URL` at port 5499 where nothing runs), exit code 1:
  ```
  Error: Cannot connect to PostgreSQL. Is Docker running? Try `docker compose up -d` and check DATABASE_URL in .env.
    [cause]: PrismaClientKnownRequestError: Invalid `prisma.$queryRaw()` invocation: ... code: 'ECONNREFUSED'
  ```

## Gotchas

- **Prettier and Windows line endings.** `npx prettier --check` flags `app.controller.ts`, `app.service.ts` and `app.controller.spec.ts` (from Lesson 02) because they have **CRLF** line endings (Windows style), while Prettier wants **LF**. We'll fix it properly (with `.gitattributes`) in the "oxlint + Prettier" roadmap step.
- **After changing `schema.prisma`**, run `npx prisma generate` (or `migrate dev`, which also generates). Otherwise TypeScript doesn't see the new model.
- **Tutorials that show `url = env("DATABASE_URL")` inside `schema.prisma`, or `provider = "prisma-client-js"`, are Prisma 6 or older.**

## Exercise

1. **See fail-fast live.** With `start:dev` running, run `docker compose stop postgres`. Nothing happens yet: why? (Hint: when does `onModuleInit` run?) Now save any `.ts` file to trigger a restart. Read the error. Then `docker compose start postgres` and save again.
2. **See the shutdown hook.** Press `Ctrl+C` in the `start:dev` terminal. Do you see `Disconnected from PostgreSQL`? Comment out `app.enableShutdownHooks()` and try again. What's different?
3. **Talk to Postgres directly** (no extra apps needed):
   ```bash
   docker compose exec postgres psql -U portal portal
   \dt          -- list tables (none yet)
   SELECT 1;    -- the same query PrismaService runs
   \q
   ```
4. **Prisma Studio:** `cd apps/api && npx prisma studio`. It opens in the browser. No tables yet, so it'll be empty. Close it with `Ctrl+C` when done (it uses RAM).
5. Bonus: inject `PrismaService` into `AppService` (constructor) and add `GET /db-time` that returns ``await this.prisma.$queryRaw`SELECT now()` ``. Notice you didn't touch `AppModule`'s imports: that's `@Global()` at work. (Remove it afterwards; the real health check is the next lesson.)

## Check yourself

1. What's an ORM, and what are the three parts of Prisma (schema, CLI, client)?
2. Why is `src/generated/prisma` git-ignored, and how does a fresh clone get it back?
3. `prisma.config.ts` and `ConfigService` both read `DATABASE_URL`. Who uses which?
4. What's a driver adapter, and why does `PrismaService` run `SELECT 1` after `$connect()`?
5. Name the lifecycle hooks in the order they run at startup and shutdown. What are their Angular cousins?
6. What happens on `Ctrl+C` without `app.enableShutdownHooks()`?
7. What's the difference between `providers` and `exports` in a module? Can a `@Global()` module skip `exports`?
8. `extends` vs `implements`: what does each do? Why must `super()` come before `this`?
9. Why did we pin Prisma with `--save-exact`? What did `npm view prisma dist-tags` show?
10. Why wrap Prisma's error in `new Error(..., { cause })` instead of letting it through?
