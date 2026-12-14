# Lesson 02: Your first NestJS project

**Date:** 2026-12-14
**Roadmap step:** `nest new api` inside `apps/`
**Files:** [`apps/api/src/`](../../apps/api/src)
**Docs:** https://docs.nestjs.com/first-steps · https://docs.nestjs.com/modules · https://docs.nestjs.com/controllers · https://docs.nestjs.com/providers · https://docs.nestjs.com/fundamentals/testing

---

## 1. New terms

| Term | Meaning | Angular equivalent |
|---|---|---|
| **Nest CLI** | Creates projects and generates files (`nest g module patient`). | Angular CLI (`ng new`, `ng g`) |
| **Bootstrap** | Startup code: build the app, start listening for HTTP. | `bootstrapApplication()` in `main.ts` |
| **Module** (`@Module`) | A box that groups related controllers + providers. The app is a tree of modules with `AppModule` as root. | `NgModule` |
| **Controller** (`@Controller`) | A class whose methods handle HTTP requests (`@Get()`, `@Post()`...). | No direct match; router + component, but for HTTP |
| **Provider / Service** (`@Injectable`) | A class with logic that Nest creates and injects. | `@Injectable()` service |
| **IoC container** | The part of Nest that creates each provider **once** (singleton) and passes it into constructors. *Inversion of Control*: the framework calls `new`, not you. | Angular's injector |
| **Platform adapter** | Nest doesn't do HTTP itself; it runs on **Express** (default) or Fastify. | — |
| **Testing module** | A mini Nest app built only for a test. | `TestBed.configureTestingModule` |
| **ESM** | ECMAScript Modules: the standard `import`/`export` system. Nest 12 projects are ESM. | Angular also uses ESM |
| **Watch mode** | `start:dev` restarts the server when a file changes. | `ng serve` |

## 2. How a request flows

```
HTTP GET /  ──►  Express  ──►  Nest router  ──►  AppController.getHello()
                                                     │
                                                     ▼
                                              AppService.getHello()
                                                     │
                     "Hello World!"  ◄── Nest turns the return value into a response
```

**Rule of thumb:** controllers are **thin** (HTTP concerns only: read params, return results). Services hold the **real logic**. Why?
- Services can be **unit-tested without HTTP**.
- The same service can be called from a controller, a cron job or a BullMQ worker.

## 3. How we created it

```bash
cd apps
npx @nestjs/cli new api --package-manager npm --skip-git --strict
```

| Flag | Why |
|---|---|
| `npx` | Run the CLI without installing it globally. |
| `--skip-git` | Don't run `git init` (we're already inside a repo; a nested repo would be a mess). |
| `--strict` | TypeScript strict mode (`strictNullChecks` etc.): more errors at compile time, fewer bugs at runtime. |

### What NestJS 12 generated that we removed (ADR-009)

- **NestJS Observe** (`ObserveModule` in `app.module.ts`, `instrument:` option in `main.ts`, `@nestjs/observe` package): a hosted monitoring service. Not in our stack.
- **`@nestjs/mau`** + `deploy` script: Nest's hosted deployment platform. We'll deploy to AWS ourselves in Phase 7.
- **AI-agent files** (`CLAUDE.md`, `AGENTS.md`, `.claude/skills`, `.agents/skills`): conflicted with our root `CLAUDE.md`.

**Lesson:** always read what a generator produced before you build on it.

### What NestJS 12 does differently from older tutorials

| Older Nest (most tutorials) | Nest 12 (our project) |
|---|---|
| CommonJS (`require`) | **ESM** (`import`), `"type": "module"` in `package.json` |
| `import { X } from './x'` | `import { X } from './x.js'` (**`.js` even in `.ts` files**) |
| Jest, `jest.fn()` | **Vitest**, `vi.fn()` |
| ESLint | **oxlint** (much faster, written in Rust) |
| `__dirname` | `import.meta.dirname` |

Why `.js` in a `.ts` file? With `"module": "nodenext"`, TypeScript doesn't rewrite import paths. The import must name the file **as it will exist after compiling**, which is `app.service.js` in `dist/`.

### The npm 10 bug

`npm install` crashed with `Cannot read properties of null (reading 'edgesOut')`. That's a bug in npm 10's resolver (Arborist) when it handles some *peer dependencies* (here from Vitest). Fix: `npx npm@11 install`. Once `package-lock.json` exists, npm 10 works, because it doesn't need to resolve the tree from scratch.

## 4. Code walkthrough

### [`main.ts`](../../apps/api/src/main.ts): entry point

```ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // 3001, because the Next.js frontend (apps/web) uses 3000.
  await app.listen(process.env.PORT ?? 3001);
}
await bootstrap();
```

`NestFactory.create(AppModule)` reads the module tree, creates every provider, connects controllers to routes. `listen` starts Express.

> **📝 Revision: async/await and top-level `await`**
> `create()` returns a `Promise` (creating providers can be async, e.g. connecting to a DB). `await` pauses `bootstrap()` until it resolves, **without blocking the event loop**: other work can still run.
> `await bootstrap();` at the end is **top-level await**, only allowed in ES modules. Old CommonJS projects wrote `bootstrap();` without waiting, so a startup error became an *unhandled promise rejection*. Now a startup failure crashes the process with a clear error.
> Related lint rule in our `.oxlintrc.json`: `no-floating-promises`, which flags a Promise you neither `await` nor handle.

> **📝 Revision: `??` vs `||`**
> `a ?? b` → `b` only if `a` is `null` or `undefined`.
> `a || b` → `b` if `a` is *falsy* (`""`, `0`, `false`, `NaN`, `null`, `undefined`).
> `PORT=0 → 0 ?? 3001 = 0` but `0 || 3001 = 3001`. For config, `??` is usually the right one.

### [`app.module.ts`](../../apps/api/src/app.module.ts): root module

```ts
@Module({
  imports: [],                    // other modules (later: ConfigModule, PrismaModule, PatientModule…)
  controllers: [AppController],   // classes that handle routes
  providers: [AppService],        // classes Nest can inject
})
export class AppModule {}
```

The class body is empty. All information is in the decorator's metadata.

> **📝 Revision: decorators**
> A decorator is a **function that runs once, when the class is defined**, not when you create an object.
> `@Module({...})` is a **decorator factory**: `Module({...})` returns the real decorator, which TypeScript calls with the class.
> Roughly what happens:
> ```ts
> function Module(meta) {
>   return function (target) {                    // target = AppModule (the class)
>     Reflect.defineMetadata('controllers', meta.controllers, target);
>     Reflect.defineMetadata('providers', meta.providers, target);
>   };
> }
> ```
> Nest's decorators **don't change your class**; they **attach metadata** (via `reflect-metadata`). `NestFactory` reads it back to build the app. Angular's `@Component({ selector })` works the same way.
> Kinds of decorators: **class** (`@Module`, `@Controller`, `@Injectable`), **method** (`@Get`), **parameter** (`@Param('id')`, `@Body()`), **property**.
> Our `tsconfig.json` has `experimentalDecorators: true` (the older decorator style Nest uses) and `emitDecoratorMetadata: true` (see below).

### [`app.controller.ts`](../../apps/api/src/app.controller.ts): HTTP layer

```ts
@Controller()                       // route prefix: @Controller('fhir/Patient') → /fhir/Patient/...
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()                            // GET on the prefix → this method
  getHello(): string {
    return this.appService.getHello();
  }
}
```

- **The return value is the response.** No `res.send()`. A string goes out as `text/html`; an object or array as `application/json`; a `Promise` is awaited first. Default status: `200` (`201` for `@Post`).
- **Dependency injection:** you never write `new AppService()`. Nest reads the constructor parameter's type, finds `AppService` in the module's `providers`, and passes the single shared instance.

> **📝 Revision: parameter properties**
> ```ts
> constructor(private readonly appService: AppService) {}
> ```
> is short for
> ```ts
> private readonly appService: AppService;
> constructor(appService: AppService) { this.appService = appService; }
> ```
> `readonly` = can't be reassigned after construction.

> **📝 Revision: how DI knows the type at runtime**
> TypeScript types are erased when compiling, so how does Nest know the parameter is `AppService`?
> `emitDecoratorMetadata: true` makes the compiler save constructor parameter types as metadata (`design:paramtypes`) on any decorated class.
> Consequence: what you inject must be a **class** (exists at runtime), not an **interface** or type alias (erased). To inject by interface you'd use a token: `@Inject('TOKEN')`.

### [`app.service.ts`](../../apps/api/src/app.service.ts): logic layer

```ts
@Injectable()
export class AppService {
  getHello(): string {
    return 'Hello World!';
  }
}
```

`@Injectable()` marks it as something Nest can create and inject. Providers are **singletons** by default: one instance shared by the whole app.

### [`app.controller.spec.ts`](../../apps/api/src/app.controller.spec.ts): unit test

```ts
const app: TestingModule = await Test.createTestingModule({
  controllers: [AppController],
  providers: [AppService],
}).compile();
appController = app.get<AppController>(AppController);
```

Builds a mini Nest app just for this test. Later we'll replace the real service with a fake:
```ts
providers: [{ provide: PatientService, useValue: { findOne: vi.fn() } }]
```
so controller tests don't touch the database.

### [`test/app.e2e-spec.ts`](../../apps/api/test/app.e2e-spec.ts): end-to-end test

Starts the **whole** app (`imports: [AppModule]`, `app.init()`) and sends a real HTTP request with **Supertest**: `request(app.getHttpServer()).get('/').expect(200)`.
**Unit test** = one class, dependencies faked. **E2E test** = the whole app, real HTTP.

## 5. Project files you'll meet

| File | Purpose |
|---|---|
| `package.json` | Dependencies and scripts. `"type": "module"` = ESM. |
| `nest-cli.json` | Nest CLI settings (`sourceRoot: src`, clean `dist/` before build). |
| `tsconfig.json` | TypeScript settings for editor + tests. |
| `tsconfig.build.json` | Settings for `nest build` (excludes tests). |
| `vitest.config.ts` / `vitest.config.e2e.ts` | Test runner config for unit / e2e. |
| `.oxlintrc.json` | Lint rules. |
| `.prettierrc` | Formatting rules (quotes, commas). |
| `.gitattributes` | `eol=lf`: store files with Linux line endings in Git (avoids Windows CRLF noise). |
| `package-lock.json` | Exact installed versions. **Commit it.** |

## 6. Commands

```bash
npm run start:dev     # dev server, restarts on change (http://localhost:3001)
npm run build         # compile to dist/
npm run start:prod    # run dist/main.js
npm test              # unit tests
npm run test:watch    # unit tests, re-run on change
npm run test:e2e      # e2e tests
npm run lint          # oxlint
npm run format        # prettier
```

## What we verified

Build ✅ · unit test 1/1 ✅ · e2e test 1/1 ✅ · lint ✅ · real server `GET /` → `200 Hello World!` ✅

## Exercise

Add `GET /ping` that returns `{ "pong": true }`:
1. In `AppService`, add `ping()` that returns `{ pong: true }`.
2. In `AppController`, add a method with `@Get('ping')` that calls it.
3. Run `npm run start:dev` and open http://localhost:3001/ping.
4. Check the `Content-Type` header in the browser dev tools (Network tab). Why is it different from `/`?
5. Bonus: add a unit test in `app.controller.spec.ts` and an e2e test in `test/app.e2e-spec.ts`.

## Check yourself

1. What's the job of a controller vs a service? Why keep controllers thin?
2. When does a decorator run? What does a Nest decorator actually do to the class?
3. Why can't you inject an `interface`?
4. Why `./app.service.js` and not `./app.service` in this project?
5. What does `await bootstrap()` at top level give you that `bootstrap()` doesn't?
6. Unit test vs e2e test: what's the difference in what they start?
7. `process.env.PORT ?? 3001` vs `|| 3001`: when do they differ?
