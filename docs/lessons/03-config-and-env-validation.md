# Lesson 03: Configuration and env validation

**Date:** 2026-12-15
**Roadmap step:** `@nestjs/config` with env validation, `.env.example`
**Files:** [`apps/api/src/config/`](../../apps/api/src/config) · [`app.module.ts`](../../apps/api/src/app.module.ts) · [`main.ts`](../../apps/api/src/main.ts) · [`.env.example`](../../apps/api/.env.example)
**Docs:** https://docs.nestjs.com/techniques/configuration · https://docs.nestjs.com/fundamentals/dynamic-modules · https://zod.dev/api
**Decision:** [ADR-010](../DECISIONS.md) (why Zod, why a custom `validate` function)

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Environment variable** | A named setting given to a process from outside the code (`PORT=3001`). Changes per machine (your laptop, CI, AWS) without changing code. | `process.env` in Next.js; `environment.ts` in Angular (but that's baked in at build time) |
| **`.env` file** | A text file of `KEY=value` lines that a library loads into `process.env` at startup. **Git-ignored**, because it holds secrets. | Next.js `.env.local` |
| **`.env.example`** | A copy of `.env` with safe placeholder values. **Committed**, so a new developer knows which variables to set. | Same idea in any project |
| **`@nestjs/config`** | Nest's package that loads `.env`, validates it, and gives you `ConfigService`. | (none built in) |
| **Dynamic module** | A module you configure while importing it, through a static method such as `forRoot()`. It returns a module with providers built from your options. | `RouterModule.forRoot(routes)`, `StoreModule.forRoot()` |
| **Global module** | A module whose providers are injectable everywhere, without importing the module again in each feature module. | `providedIn: 'root'` |
| **`ConfigService`** | The injectable service you read settings from: `config.get('PORT')`. | (none built in) |
| **Fail fast** | Check everything at startup and crash right away with a clear message, instead of failing later in a random request. | |
| **Schema** | A description of the shape and rules of some data, used to check it at runtime. | Like `Validators` in Angular reactive forms, but for any object |
| **Zod** | A TypeScript library for schemas. It checks data at runtime **and** gives you its TypeScript type. | Common in Next.js (server actions, react-hook-form) |
| **Coercion** | Turning a value into another type before checking it (`"3001"` → `3001`). | `Number(x)` |

## 2. The problem we solved

Before this lesson, `main.ts` had:

```ts
await app.listen(process.env.PORT ?? 3001);
```

Three problems with reading `process.env` directly:

1. **Everything is a string.** `process.env.PORT` is `"3001"`, not `3001`. For `REDIS_PORT` we would have to remember `Number(...)` every time.
2. **No checks.** If `DATABASE_URL` is missing or misspelled (`DATABSE_URL`), the app starts happily. It only breaks when the first request touches the database, maybe hours later, with a confusing error.
3. **No types.** `process.env.ANYTHING` is `string | undefined`. TypeScript can't catch a typo in the name.

The fix: **one schema** that lists every variable, its type and its rules. It runs **once at startup**. If it fails, the app doesn't start.

```
npm run start:dev
   │
   ▼
ConfigModule.forRoot()  ──►  loads apps/api/.env into process.env
   │
   ▼
validateEnv(rawVars)    ──►  Zod checks every variable
   │                          ├─ ❌ problem → throw → app exits with code 1, message says which variable
   ▼                          └─ ✅ ok → returns clean, typed values (numbers are numbers)
ConfigService           ──►  injectable anywhere: config.get('PORT') → 3001 (number)
```

## 3. Installing

```bash
cd apps/api
npx npm@11 install @nestjs/config zod
```

We used `npx npm@11` because of the npm 10 bug from Lesson 02. It installed `@nestjs/config` 12 and **Zod 4**.

> ⚠️ **Zod 3 vs Zod 4 in tutorials.** Most tutorials online use Zod 3. Two differences you will see:
> - URL check: Zod 3 `z.string().url()` → Zod 4 `z.url()`
> - Error formatting: Zod 3 `error.format()` → Zod 4 `z.prettifyError(error)`

## 4. Code walkthrough

### [`config/env.schema.ts`](../../apps/api/src/config/env.schema.ts): the schema

```ts
import { z } from 'zod';

export const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_HOST: z.string().min(1),
  REDIS_PORT: z.coerce.number().int().positive().default(6379),
});
```

Read each line left to right, like a chain of rules:

| Line | Meaning |
|---|---|
| `z.object({...})` | The input must be an object with these keys. Extra keys (like `PATH`, `HOME` from your OS) are **dropped** from the result. |
| `z.coerce.number()` | Run `Number(value)` first, then check it's a number. `"3001"` → `3001`; `"abc"` → `NaN` → error. |
| `.int().positive()` | Must be a whole number above 0. |
| `.default(3001)` | If missing, use 3001. So `PORT` is optional in `.env`. |
| `z.url({ protocol: /^postgres(ql)?$/ })` | Must be a valid URL **and** start with `postgres://` or `postgresql://`. No `.default()`, so it's **required**. |
| `z.string().min(1)` | A non-empty string. |

```ts
export type Env = z.infer<typeof envSchema>;
```

This line creates a TypeScript type **from** the schema. We never write the type by hand:

```ts
// What TypeScript sees for Env:
type Env = {
  PORT: number;
  DATABASE_URL: string;
  REDIS_HOST: string;
  REDIS_PORT: number;
};
```

> **📝 Revision: `typeof` in a type position, and type inference from a schema**
> In TypeScript, `typeof` has two meanings:
> - In **normal code**: `typeof x === 'string'` is the JavaScript runtime check.
> - In a **type position** (after `type X =` or `:`): `typeof envSchema` means "the TypeScript type of the variable `envSchema`".
>
> `envSchema` is a **value** (an object that exists at runtime). `z.infer<...>` is a **type helper** that looks at that value's type and works out what data it accepts.
> Why this matters: the schema is the **single source of truth**. Add `JWT_SECRET: z.string()` to the schema and `Env` gets `JWT_SECRET: string` automatically. The runtime check and the type can't drift apart.
> You already met this idea if you've used `z.infer` with react-hook-form in Next.js.

```ts
export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);

  if (!result.success) {
    throw new Error(
      `Invalid environment variables:\n${z.prettifyError(result.error)}`,
    );
  }

  return result.data;
}
```

- **`parse` vs `safeParse`:** `parse()` throws on bad data. `safeParse()` never throws; it returns `{ success: true, data }` or `{ success: false, error }`. We use `safeParse` so **we** decide what the error message looks like.
- **`Record<string, unknown>`**: "an object with string keys whose values we don't know yet". `unknown` is the safe version of `any`: TypeScript won't let you use it until you've checked it. That's exactly what Zod does.
- **Throwing stops the app.** Nest calls this function while building `ConfigModule`. An error here aborts `NestFactory.create()`, and the top-level `await bootstrap()` (Lesson 02) turns that into a crash with exit code 1.
- **What we return is what `ConfigService` serves.** So `config.get('PORT')` gives `3001` (number), not `"3001"`.

### [`app.module.ts`](../../apps/api/src/app.module.ts): registering the module

```ts
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

**`ConfigModule.forRoot({...})`** is a **dynamic module**. A normal (static) module like `AppModule` always contains the same things. A dynamic module is created by a function call, so it can use your options to build its providers. Here, `forRoot()` returns a module whose `ConfigService` has already loaded `.env` and run our `validate` function.

**Naming convention:**

| Method | Meaning | Example |
|---|---|---|
| `forRoot()` | Configure **once**, in the root module. | `ConfigModule.forRoot()`, `BullModule.forRoot()` (Phase 4) |
| `forFeature()` | Add extra config per feature module. | `BullModule.registerQueue()`, `ConfigModule.forFeature()` |
| `forRootAsync()` | Same as `forRoot`, but options come from another provider (often `ConfigService`). | `JwtModule.registerAsync()` (Phase 2) |

Angular uses the same convention: `RouterModule.forRoot(routes)` in the root, `RouterModule.forChild(routes)` in lazy modules.

**`isGlobal: true`** makes `ConfigService` injectable in **every** module. Without it, each feature module (`PatientModule`, `AppointmentModule`...) would need `imports: [ConfigModule]`. Use global modules **sparingly**, only for things almost everything needs (config, database). Otherwise you lose the clear "who depends on what" picture that modules give you.

**Where does it find `.env`?** By default, in the **current working directory**, the folder you ran the command from. `npm run start:dev` runs in `apps/api`, so it loads `apps/api/.env`. You can change this with `envFilePath`.

### [`main.ts`](../../apps/api/src/main.ts): reading config

```ts
const app = await NestFactory.create(AppModule);

const config = app.get<ConfigService<Env, true>>(ConfigService);
const port = config.get('PORT', { infer: true });

await app.listen(port);
```

- **`app.get(ConfigService)`**: `main.ts` isn't a class, so we can't use constructor injection here. `app.get()` asks the IoC container directly for the instance. Inside services and controllers you'd use the constructor instead:
  ```ts
  constructor(private readonly config: ConfigService<Env, true>) {}
  ```
- **`ConfigService<Env, true>`**: two **generic** parameters (see the revision box below). `Env` tells it which keys exist. `true` says "these were validated", so `get()` returns `number`, not `number | undefined`.
- **`{ infer: true }`**: tells `get()` to look up the type of `'PORT'` in `Env`. Now `config.get('PROT', { infer: true })` is a **compile error**: typos are caught before you run anything.
- The old `?? 3001` is gone: the default now lives in **one** place, the schema.

> **📝 Revision: TypeScript generics**
> A **generic** is a type parameter: a placeholder filled in when you use the function or class. You've used them already: `Array<string>`, `Promise<User>`, `useState<number>(0)`.
> ```ts
> function first<T>(items: T[]): T { return items[0]; }
> first<number>([1, 2]);   // T = number, returns number
> first(['a', 'b']);       // T inferred as string
> ```
> `ConfigService<K, WasValidated>` is a generic class. `K` = the shape of your config, `WasValidated` = `true`/`false`. Inside the library, `get(key)` has a return type computed from `K[key]`. That's how it knows `PORT` is a `number`.
> `app.get<ConfigService<Env, true>>(ConfigService)`: the part in `<...>` is the **type** (for the compiler only). The argument in `(...)` is the **class value** (the runtime token Nest looks up). TypeScript types disappear at runtime, which is why Nest needs the class itself.

### [`config/env.schema.spec.ts`](../../apps/api/src/config/env.schema.spec.ts): unit tests

Five tests on `validateEnv`, **without starting Nest**. That's one reason we wrote our own function (ADR-010):

| Test | Checks |
|---|---|
| valid env | `"3001"` becomes `3001` (coercion works) |
| missing ports | defaults 3001 / 6379 are applied |
| missing `DATABASE_URL` | throws, message mentions `DATABASE_URL` |
| `mysql://...` URL | throws (wrong protocol) |
| `PORT=abc` | throws |

```ts
const { DATABASE_URL: _url, ...rest } = validEnv;
```

> **📝 Revision: object rest in destructuring**
> This pulls `DATABASE_URL` out into a variable `_url`, and puts **all the other keys** into `rest`. It's an easy way to get "the object without one key" without mutating the original.
> The `_` prefix tells the linter "I know this variable is unused; that's on purpose".

### [`.env.example`](../../apps/api/.env.example) and `.env`

```bash
PORT=3001
DATABASE_URL=postgresql://portal:portal@localhost:5432/portal
REDIS_HOST=localhost
REDIS_PORT=6379
```

- `.env.example` is **committed**. `.env` is **git-ignored** (the root `.gitignore` has `.env`, `.env.*` and `!.env.example`; the `!` means "except this one").
- Set it up on a new machine with `cp .env.example .env`.
- The `DATABASE_URL` parts match `docker-compose.yml`:
  ```
  postgresql://portal:portal@localhost:5432/portal
  │            │      │      │         │    └─ database name   (POSTGRES_DB)
  │            │      │      │         └─ port                 (ports: 5432)
  │            │      │      └─ host
  │            │      └─ password                              (POSTGRES_PASSWORD)
  │            └─ user                                         (POSTGRES_USER)
  └─ protocol
  ```
- **Rule:** every time you add a variable to the schema, add it to `.env.example` in the same commit.

## 5. Why not the other options?

| Option | Why not (for us) |
|---|---|
| Keep reading `process.env` | No checks, no types, string-only (section 2). |
| **Joi** (`validationSchema: Joi.object(...)`, in the Nest docs) | Works, but gives no TypeScript type. You'd write `Env` by hand and keep it in sync yourself. |
| Zod via `validationSchema: envSchema` | `@nestjs/config` 12 accepts Zod directly (Standard Schema). Less code, but we wanted our own error message and a function we can unit-test. Both are fine. |
| `class-validator` + a config class | The Nest docs show this too. More boilerplate; we'll meet `class-validator` in Phase 1 for **request** DTOs. |

## What we verified

- Unit tests 6/6 ✅ (5 new + 1 old) · e2e 1/1 ✅ · lint ✅ · build ✅
- **Fail-fast demo:** running the built app from a folder with no `.env`:
  ```
  ERROR [ExceptionHandler] Error: Invalid environment variables:
  ✖ Invalid input: expected string, received undefined
    → at DATABASE_URL
  ```
  Exit code 1, and the message names the variable. ✅

## Gotcha: watch mode doesn't watch `.env`

`npm run start:dev` restarts when a file in `src/` changes, **not** when `.env` changes. After editing `.env`, stop the server (`Ctrl+C`) and start it again, or save any `.ts` file.

## Exercise

1. **Break it on purpose.** In `apps/api/.env`, change `DATABASE_URL=` to `DATABSE_URL=` (typo). Restart `start:dev`. Read the error. Fix it.
2. Set `PORT=abc`. What does the error say? Then remove the `PORT` line completely. Which port does the app use, and why?
3. **Add a variable.** Add `NODE_ENV` to the schema, allowing only `development`, `test` or `production`, with default `development`.
   Hint: `z.enum([...])`. Add it to `.env.example` too. Write a test that `NODE_ENV=staging` throws.
4. In `main.ts`, try `config.get('PROT', { infer: true })`. What does the editor say? Now remove `{ infer: true }`. What type does `port` have?
5. Bonus: inject `ConfigService<Env, true>` into `AppService` through the constructor and make `getHello()` return `Hello World! (port 3001)`. Run the unit test. Does it still pass? If not, why (hint: what does the testing module provide)?

## Check yourself

1. Why is `.env` git-ignored but `.env.example` committed?
2. What's a dynamic module? Name one in Angular and two more you'll meet in this project.
3. What does `isGlobal: true` do, and why shouldn't every module be global?
4. `parse()` vs `safeParse()`: what's the difference?
5. Why do we need `z.coerce.number()` for `PORT` instead of `z.number()`?
6. What does `z.infer<typeof envSchema>` give you, and why is that better than writing the type by hand?
7. In `app.get<ConfigService<Env, true>>(ConfigService)`, why do we write `ConfigService` twice?
8. What does "fail fast" mean, and what would happen without it if `DATABASE_URL` had a typo?
