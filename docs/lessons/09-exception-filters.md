# Lesson 09: Exception filters and OperationOutcome

**Date:** 2026-12-16
**Roadmap step:** `FhirExceptionFilter` → `OperationOutcome`
**Files:** [`fhir-exception.filter.ts`](../../apps/api/src/fhir/common/fhir-exception.filter.ts) · [`operation-outcome.ts`](../../apps/api/src/fhir/common/operation-outcome.ts) · their `.spec.ts` files · [`app.module.ts`](../../apps/api/src/app.module.ts) · [`test/app.e2e-spec.ts`](../../apps/api/test/app.e2e-spec.ts)
**Docs:** https://docs.nestjs.com/exception-filters · https://docs.nestjs.com/faq/request-lifecycle · https://hl7.org/fhir/R4/operationoutcome.html · https://hl7.org/fhir/R4/valueset-issue-type.html

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Exception filter** | A class that catches errors thrown while handling a request and writes the error response. | `ErrorHandler` + `catchError` in an `HttpInterceptor`; Next.js `error.tsx` |
| **`@Catch(...)`** | Decorator saying which errors the filter handles. `@Catch(HttpException)` = only those; `@Catch()` = **everything**. | (none) |
| **`ArgumentsHost`** | Gives the filter access to the request and response. `host.switchToHttp()` → `getRequest()`, `getResponse()`. Abstract because Nest also does WebSockets and microservices. | (none) |
| **`BaseExceptionFilter`** | Nest's built-in filter (the one that sends `{ statusCode, message, error }`). We extend it, and call `super.catch()` for routes that aren't ours. | (none) |
| **Global enhancer** | A filter, guard, pipe or interceptor applied to every route. | `HTTP_INTERCEPTORS` multi-provider |
| **`APP_FILTER`** | A special token: `{ provide: APP_FILTER, useClass: X }` in any module's `providers` makes X a global filter, created with DI. | `{ provide: ErrorHandler, useClass: MyErrorHandler }` |
| **OperationOutcome** | FHIR's error resource: a list of `issue`s, each with `severity`, `code`, `diagnostics`. | An error response body |
| **Issue code** | A fixed FHIR code for the kind of problem: `invalid`, `not-found`, `forbidden`, `conflict`, `exception`... | HTTP status, but FHIR's own list |

## 2. Where filters sit in a request

```
Request ─► Middleware ─► Guards ─► Interceptors (before) ─► Pipes ─► Controller ─► Service
                                                                                      │
Response ◄──────────── Interceptors (after) ◄──────────────────────────────────────────┘

   An error thrown ANYWHERE from Guards to Service
   ─────────────────────────────────────────────►  Exception filter ─► error response
```

Filters are the **last** step, and only for errors. Throw from a guard (401), a pipe (400), a service (404) or hit a bug (500): the filter sees it. Note the "after" part of interceptors is skipped. That's why our filter sets `application/fhir+json` itself instead of relying on the content-type interceptor (next lesson).

Nest picks filters from the most specific scope first: **method** `@UseFilters()` → **controller** `@UseFilters()` → **global**. The first one whose `@Catch()` matches wins.

## 3. The design: one global filter that checks the path

CLAUDE.md: FHIR endpoints return OperationOutcome; `/api/...` endpoints don't (e.g. `/api/health` sends `{ status, database }` with 503).

| Option | Problem |
|---|---|
| `@UseFilters(FhirExceptionFilter)` on each FHIR controller | `GET /fhir/Nope` has **no controller**, so it gets Nest's JSON 404, not FHIR. Easy to forget on a new controller. |
| ✅ **Global filter, checks `request.path`** | `/fhir` or `/fhir/...` → OperationOutcome. Anything else → `super.catch()`, so Nest's default behaviour stays exactly as it was. |

`isFhirPath()` checks `path === '/fhir' || path.startsWith('/fhir/')`, so `/fhirfoo` is *not* treated as FHIR.

## 4. Code walkthrough

### [`operation-outcome.ts`](../../apps/api/src/fhir/common/operation-outcome.ts): plain functions

```ts
const ISSUE_CODE_BY_STATUS: Record<number, IssueCode> = {
  400: 'invalid', 401: 'login', 403: 'forbidden', 404: 'not-found', 409: 'conflict',
};

export function issueCodeForStatus(status: number): IssueCode {
  if (status >= 500) return 'exception';
  return ISSUE_CODE_BY_STATUS[status] ?? 'processing';
}

export function buildOperationOutcome(status: number, messages: string[]): OperationOutcome {
  const code = issueCodeForStatus(status);
  const texts = messages.length > 0 ? messages : ['An error occurred'];
  return {
    resourceType: 'OperationOutcome',
    issue: texts.map((diagnostics) => ({ severity: 'error', code, diagnostics })),
  };
}
```

- Same idea as Lesson 08: no dependencies → plain functions. Services can use `buildOperationOutcome` later too.
- `type IssueCode = OperationOutcomeIssue['code']`: an **indexed access type**. It takes the type of the `code` field from Medplum's interface, so a typo like `'not_found'` fails to compile.
- The empty-list guard: R4 says `issue` is `1..*`. An OperationOutcome with zero issues is invalid FHIR.

### [`fhir-exception.filter.ts`](../../apps/api/src/fhir/common/fhir-exception.filter.ts): the filter

```ts
@Catch()
export class FhirExceptionFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(FhirExceptionFilter.name);

  override catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();

    if (!isFhirPath(request.path)) {
      super.catch(exception, host);       // not ours: Nest's default response
      return;
    }

    const { status, messages } = describeException(exception);

    if (!(exception instanceof HttpException)) {
      this.logger.error(`${request.method} ${request.originalUrl} failed`, /* stack */);
    }

    http.getResponse<Response>()
      .status(status)
      .type('application/fhir+json')
      .json(buildOperationOutcome(status, messages));
  }
}
```

| Line | Why |
|---|---|
| `@Catch()` (empty) | Catch **everything**, including plain `Error`s from bugs or Prisma. `@Catch(HttpException)` would let those fall through to Nest's default 500. |
| `extends BaseExceptionFilter` | Gives us `super.catch()` for non-FHIR routes. |
| `exception: unknown` | Anything can be thrown in JavaScript (even a string). `unknown` forces us to check before using it. |
| `getRequest<Request>()` | Express's `Request` type (`import type` from `express`). |
| `describeException()` | Gets `status` and `messages` out of any thrown value (below). |
| Log only non-HTTP errors | A 404 or 409 is normal and expected. A plain `Error` is a bug: we want its stack trace in the logs. |
| `.type('application/fhir+json')` | FHIR content type, even for errors. |

### `describeException()`: what's inside an `HttpException`

| What was thrown | `getResponse()` returns | Our messages |
|---|---|---|
| `new NotFoundException('Patient/abc not found')` | `{ message: 'Patient/abc not found', error: 'Not Found', statusCode: 404 }` | `['Patient/abc not found']` |
| `ValidationPipe` failure (later) | `{ message: ['name is required', '...'], error, statusCode: 400 }` | one per array item |
| `new HttpException('Slot already booked', 409)` | `'Slot already booked'` (a string) | `['Slot already booked']` |
| `new Error('relation "patient" does not exist')` | (not an HttpException) | `['Internal server error']`, status 500 |

**Why hide the 500 details?** Error messages from the database or a library can contain SQL, table names, file paths or even patient data. In a health app that's a real leak. The client gets a generic message; the details go to our logs.

### [`app.module.ts`](../../apps/api/src/app.module.ts): registering it globally

```ts
providers: [
  AppService,
  { provide: APP_FILTER, useClass: FhirExceptionFilter },
],
```

Two ways to make a filter global:

| | `app.useGlobalFilters(new X())` in `main.ts` | ✅ `{ provide: APP_FILTER, useClass: X }` |
|---|---|---|
| Created by | you, with `new` | Nest, with DI (it could inject services) |
| In e2e tests | **missing**: tests build the app from `AppModule`, not `main.ts` | included |
| `BaseExceptionFilter` | needs the HTTP adapter passed in by hand | Nest provides it |

## 5. Tests

| File | Kind | What it checks |
|---|---|---|
| [`operation-outcome.spec.ts`](../../apps/api/src/fhir/common/operation-outcome.spec.ts) | unit | status → code table (8 cases); one issue; several issues; empty list still gives one issue |
| [`fhir-exception.filter.spec.ts`](../../apps/api/src/fhir/common/fhir-exception.filter.spec.ts) | unit | 404 → OperationOutcome + fhir+json; validation array → several issues; string body; plain `Error` → 500, generic text, logged, details not leaked; 409 not logged; `/api/health`, `/`, `/fhirfoo` → `super.catch()` |
| [`test/app.e2e-spec.ts`](../../apps/api/test/app.e2e-spec.ts) | e2e | `GET /fhir/Nope` → 404 OperationOutcome with `application/fhir+json`; `GET /api/nope` → Nest's normal JSON 404 |

The fake `ArgumentsHost` in the unit test has only what the filter uses: `switchToHttp().getRequest()` / `getResponse()`. The fake response is the interesting part:

```ts
const response = { status: vi.fn(), type: vi.fn(), json: vi.fn() };
response.status.mockReturnValue(response);   // so .status(...).type(...).json(...) chains
response.type.mockReturnValue(response);
```

Express's `res.status()` returns `res` itself, so calls can be chained. The fake must do the same, or `.type` would be called on `undefined`.

## 6. What we verified

- Unit 52/52 ✅ (19 new) · e2e 4/4 ✅ (2 new) · `tsc` ✅ · lint ✅ · `format:check` ✅ · build ✅
- Live, against the running dev server:
  - `GET /fhir/Patient/abc` → `404`, `Content-Type: application/fhir+json`, OperationOutcome body.
  - `docker compose stop postgres`, then `GET /api/health` → `503 {"status":"error","database":"down"}`, unchanged by the new filter. Postgres started again → `up`.

> **Revision: `override`.** `override catch(...)` says "this replaces a method from the parent class". If the parent didn't have `catch`, TypeScript would error, which protects against typos.

> **Revision: `instanceof` narrowing.** Inside `if (exception instanceof HttpException) { ... }`, TypeScript knows `exception` is an `HttpException`, so `.getStatus()` is allowed. Outside, it's still `unknown`.

> **Revision: `unknown` vs `any`.** Both accept any value. `any` lets you do anything with it (unsafe); `unknown` lets you do nothing until you check what it is. Use `unknown` for caught errors.

## Gotchas

- **`@Catch(HttpException)` doesn't catch bugs.** A plain `Error` skips it. We use `@Catch()`.
- **Interceptors' "after" logic doesn't run on errors.** Set error response headers in the filter.
- **`useGlobalFilters` in `main.ts` isn't in e2e tests.** Use `APP_FILTER` so tests run the same filters as the real app.
- **Never send raw error messages for 500s.** Log them.
- **`/fhirfoo` is not `/fhir`.** Check for `/fhir/` with the slash.

## Exercise

1. **See it live.** With `start:dev` running, open http://localhost:3001/fhir/Anything and http://localhost:3001/api/anything. Compare the bodies and the `Content-Type` in the Network tab.
2. **Throw a bug.** Temporarily add a controller method on `AppController`: `@Get('fhir/crash') crash() { throw new Error('secret SQL here'); }`. Call it. What does the client see? What appears in the terminal? Remove it.
3. **Change the scope.** Remove the `APP_FILTER` provider and instead add `@UseFilters(FhirExceptionFilter)` on `AppController`. Run `npm run test:e2e`. Which test fails, and why? Undo.
4. **Add a code.** FHIR has `too-costly`. Which HTTP status would you map it to? (Hint: 429 is not a perfect fit; look at the issue-type list.) Add it with a test, then decide whether to keep it.

## Check yourself

1. Where in the request lifecycle do exception filters run, and which errors reach them?
2. What's the difference between `@Catch(HttpException)` and `@Catch()`?
3. Why is our filter global and path-based, instead of `@UseFilters()` on each FHIR controller?
4. What does `super.catch(exception, host)` do here?
5. Why register with `APP_FILTER` instead of `app.useGlobalFilters()`?
6. A `ValidationPipe` fails on 3 fields. What does the OperationOutcome look like?
7. Why does a Prisma crash return "Internal server error" instead of the real message? Where does the real message go?
8. Why does the filter set `Content-Type` itself?
