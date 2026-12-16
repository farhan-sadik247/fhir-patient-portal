# Lesson 05: Health endpoint, your first feature module

**Date:** 2026-12-16
**Roadmap step:** `GET /api/health`
**Files:** [`src/health/`](../../apps/api/src/health) · [`app.module.ts`](../../apps/api/src/app.module.ts) · [`test/app.e2e-spec.ts`](../../apps/api/test/app.e2e-spec.ts)
**Docs:** https://docs.nestjs.com/controllers · https://docs.nestjs.com/modules#feature-modules · https://docs.nestjs.com/exception-filters#built-in-http-exceptions · https://docs.nestjs.com/fundamentals/testing

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Health check** | A cheap endpoint that tells machines (Docker, a load balancer, an uptime monitor) whether the app can do its job. | (none) |
| **Feature module** | A module for one feature (`HealthModule`), imported by `AppModule`. Groups its controller and providers. | A feature `NgModule` |
| **Route path** | `@Controller('api/health')` sets the base path; `@Get()` adds the method and an optional sub-path. | `app/api/health/route.ts` exporting `GET` |
| **Global prefix** | `app.setGlobalPrefix('api')` puts *every* route under `/api`. We don't use it (see section 3). | `basePath` in `next.config` |
| **HTTP exception** | A class like `ServiceUnavailableException` (503) or `NotFoundException` (404). Throw it and Nest sends that status code. | `return new Response(null, { status: 503 })` |
| **503 Service Unavailable** | "I'm running, but I can't serve requests right now" (for example, the database is down). | Same HTTP code everywhere |
| **`useValue` provider** | In a testing module: "when someone asks for X, give them this object". Used for fakes. | `{ provide: X, useValue: fake }` in `TestBed` |
| **`satisfies`** | TypeScript operator: checks a value matches a type without changing the value's type. | Same TypeScript |

## 2. How the pieces fit

```
GET /api/health
      │
      ▼
AppModule ── imports ──► HealthModule
                           ├─ HealthController  (HTTP: path, status codes)
                           │        │ asks for (constructor)
                           │        ▼
                           └─ HealthService     (logic: "is the DB up?")
                                    │ asks for (constructor)
                                    ▼
                           PrismaService  ← from the global PrismaModule (Lesson 04)
                                    │ SELECT 1
                                    ▼
                               PostgreSQL
```

Responses:

| Database | Status code | Body |
|---|---|---|
| reachable | 200 | `{ "status": "ok", "database": "up" }` |
| down | 503 | `{ "status": "error", "database": "down" }` |

## 3. Why `'api/health'` on the controller, and not a global prefix

CLAUDE.md says: FHIR routes live under `/fhir`, everything else under `/api`. `app.setGlobalPrefix('api')` would turn `/fhir/Patient` into `/api/fhir/Patient`. You *can* exclude routes from a global prefix, but that's one more rule to remember. Writing the full path on each controller is plain and easy to read.

## 4. Why hand-written, and not `@nestjs/terminus`

Terminus is Nest's official health-check package. It's good, but it hides the idea behind indicators and decorators. Our check is 10 lines, and you can see every step. If we later need memory and disk checks, switching is easy.

## 5. Code walkthrough

### [`health.service.ts`](../../apps/api/src/health/health.service.ts): the logic

```ts
@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  async isDatabaseUp(): Promise<boolean> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }
}
```

- `PrismaService` is injected **without importing `PrismaModule`** in `HealthModule`. That's `@Global()` from Lesson 04.
- The service returns a `boolean`. It knows nothing about HTTP. **Rule of thumb: services do the work, controllers translate it to HTTP.** It makes the service easy to test and reuse (a cron job could call it too).
- `catch {` without `(error)`: we don't need the error, only "did it fail?".

### [`health.controller.ts`](../../apps/api/src/health/health.controller.ts): the HTTP layer

```ts
@Controller('api/health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  async check(): Promise<HealthResponse> {
    const databaseUp = await this.healthService.isDatabaseUp();
    if (!databaseUp) {
      throw new ServiceUnavailableException({ status: 'error', database: 'down' } satisfies HealthResponse);
    }
    return { status: 'ok', database: 'up' };
  }
}
```

- **Returning** an object → Nest sends it as JSON with **200**.
- **Throwing** an HTTP exception → Nest catches it and sends that status code. If you pass an **object**, that object is the whole JSON body. (Pass a string instead and Nest builds `{ statusCode, message, error }` for you.)
- `satisfies HealthResponse`: TypeScript checks the shape (a typo like `databse` would be an error), but the value stays an ordinary object.
- `HealthResponse` is `export`ed so tests (and later Swagger) can use it.

### [`health.module.ts`](../../apps/api/src/health/health.module.ts)

```ts
@Module({
  controllers: [HealthController],
  providers: [HealthService],
})
export class HealthModule {}
```

No `exports`: nobody outside needs `HealthService`. No `imports`: `PrismaService` is global. Then `AppModule` adds `HealthModule` to its `imports`. **A controller that isn't in a module imported (directly or indirectly) by `AppModule` doesn't exist for Nest.** No error, just a 404.

> **Nest CLI equivalent.** `nest g module health`, `nest g controller health`, `nest g service health` would create the same three files and wire them into the modules. We wrote them by hand so you see every line; try the CLI in the exercise.

### Tests

| File | Kind | What it checks |
|---|---|---|
| [`health.service.spec.ts`](../../apps/api/src/health/health.service.spec.ts) | unit | Fake `PrismaService` (`{ $queryRaw: vi.fn() }`): resolves → `true`, rejects → `false` |
| [`health.controller.spec.ts`](../../apps/api/src/health/health.controller.spec.ts) | unit | Fake `HealthService` via `useValue`: up → body, down → `ServiceUnavailableException` with our body |
| [`test/app.e2e-spec.ts`](../../apps/api/test/app.e2e-spec.ts) | e2e | Real app + real Postgres: `GET /api/health` → 200 `{ status: 'ok', database: 'up' }` |

Two ways to build the thing under test, both used here:
- **`new HealthService(fake)`**: simplest, when the class has one dependency.
- **`Test.createTestingModule({ providers: [{ provide: HealthService, useValue: fake }] })`**: lets Nest do the injection, like Angular's `TestBed`. Closer to the real app.

> **Revision: `ReturnType<typeof vi.fn>`.** `typeof vi.fn` is the type of the `vi.fn` function; `ReturnType<...>` is what it returns, which is a mock. So `{ $queryRaw: ReturnType<typeof vi.fn> }` means "an object whose `$queryRaw` is a mock", so `.mockResolvedValue()` type-checks.

> **Revision: `as unknown as PrismaService`.** Our fake has one method; the real class has dozens. TypeScript won't let you cast directly between such different types, so you go through `unknown` first. Fine in tests, a smell in app code.

## What we verified

- Unit tests 14/14 ✅ (4 new) · e2e 2/2 ✅ (real Postgres) · lint ✅ · Prettier ✅ on new/changed files (the 3 Lesson-02 CRLF files still flagged, as before)

## Gotchas

- **Mixed line endings.** Editing a CRLF file can leave it with both CRLF and LF lines, and Prettier flags it. `npx prettier --write <file>` fixes one file; the `.gitattributes` fix comes in the next step.
- **Forgot to import the module into `AppModule`?** You get a plain 404, no error at startup.
- **Don't put secrets in health output.** Never return the `DATABASE_URL` or error messages from Prisma: this endpoint is public.

## Exercise

1. **See the 503.** Run `npm run start:dev`, open http://localhost:3001/api/health. Then `docker compose stop postgres` and refresh (no restart needed: the check runs on every request). Look at the status code in the browser's Network tab. Start Postgres again and refresh.
2. **Use the CLI.** On a scratch branch, run `npx nest g module ping`, `npx nest g controller ping --no-spec`. Look at what it changed in `app.module.ts`. Make `GET /api/ping` return `{ pong: true }`. Then delete the branch.
3. **Global prefix experiment.** Add `app.setGlobalPrefix('api')` in `main.ts` and change the controller to `@Controller('health')`. Does `/api/health` still work? What happens to `GET /`? Undo it. Why would this hurt the `/fhir` routes later?
4. **Throw a string.** Temporarily change the 503 to `throw new ServiceUnavailableException('Database down')`. What body comes back now?

## Check yourself

1. What's a feature module, and what happens if you forget to import it into `AppModule`?
2. Why does `HealthModule` not need `imports: [PrismaModule]`?
3. Why does `HealthService` return a `boolean` instead of throwing an HTTP exception itself?
4. What does Nest send when a handler returns an object? When it throws `ServiceUnavailableException({...})`? When it throws one with a string?
5. When is 503 the right status code, and how is it different from 500?
6. Why didn't we use `app.setGlobalPrefix('api')`?
7. `new HealthService(fake)` vs `Test.createTestingModule` with `useValue`: when would you pick each?
8. What does `satisfies` check, and how is it different from `as`?
