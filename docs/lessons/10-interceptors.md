# Lesson 10: Interceptors (FHIR content type)

**Date:** 2026-12-16
**Roadmap step:** `FhirContentTypeInterceptor`
**Files:** [`fhir-content-type.interceptor.ts`](../../apps/api/src/fhir/common/fhir-content-type.interceptor.ts) · [`fhir-path.ts`](../../apps/api/src/fhir/common/fhir-path.ts) · their `.spec.ts` files · [`app.module.ts`](../../apps/api/src/app.module.ts) · [`test/fhir-common.e2e-spec.ts`](../../apps/api/test/fhir-common.e2e-spec.ts)
**Docs:** https://docs.nestjs.com/interceptors · https://docs.nestjs.com/faq/request-lifecycle · https://hl7.org/fhir/R4/http.html#mime-type · https://rxjs.dev/api/operators/tap

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Interceptor** | A class that wraps a route handler: code **before** it runs and **after** it returns. Can change the result, add headers, time the request, cache... | `HttpInterceptor`, but on the server; Next.js `middleware.ts` is the closest |
| **`NestInterceptor`** | The interface: one method, `intercept(context, next)`. | `HttpInterceptor.intercept(req, next)` |
| **`ExecutionContext`** | Like `ArgumentsHost` (Lesson 09) plus info about *which* controller and method will run. `switchToHttp()` gives request/response. | (none) |
| **`CallHandler`** | `next`. Calling `next.handle()` runs the route handler and returns its result as an **Observable**. | `HttpHandler` (`next.handle(req)`) |
| **`tap`** | RxJS operator: do something when a value passes by, without changing it. | Same RxJS |
| **`APP_INTERCEPTOR`** | Token to register a global interceptor as a provider, like `APP_FILTER`. | `HTTP_INTERCEPTORS` multi-provider |
| **Media type / MIME type** | The `Content-Type` value. FHIR JSON is `application/fhir+json`. The `+json` suffix means "JSON, with FHIR rules". | Same HTTP |
| **Test-only controller** | A controller declared inside a test file and added to the testing module, to give the app a route to test. | A test host component in `TestBed` |

## 2. You already know this from Angular

```ts
// Angular (browser, outgoing requests)
intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
  const authReq = req.clone({ setHeaders: { Authorization: 'Bearer ...' } }); // before
  return next.handle(authReq).pipe(tap(() => console.log('done')));            // after
}

// NestJS (server, incoming requests)
intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
  // before: runs before the route handler
  return next.handle().pipe(tap(() => { /* after: handler finished */ }));
}
```

Same idea: `next.handle()` means "carry on to the real work", and `.pipe(...)` lets you act on what comes back.

## 3. Where it sits in the lifecycle

```
Request ─► Middleware ─► Guards ─► Interceptor BEFORE ─► Pipes ─► Handler
                                                                     │ result
Response ◄── Nest sends it ◄── Interceptor AFTER (tap) ◄─────────────┘

Error anywhere ─► (AFTER is skipped) ─► Exception filter
```

That last line is why we needed both pieces:

| Outcome | Who sets `application/fhir+json` |
|---|---|
| Handler returns a resource | **`FhirContentTypeInterceptor`** (this lesson) |
| Something throws | **`FhirExceptionFilter`** (Lesson 09) |
| Unknown route `/fhir/Nope` | the filter (no handler, so no interceptor runs at all) |

## 4. Why an interceptor and not `@Header()`

Nest has a built-in decorator:

```ts
@Get(':id')
@Header('Content-Type', 'application/fhir+json')
findOne() { ... }
```

Fine for one route. We'll have ~20 FHIR handlers (6 resources × read/search/create/update). Writing it 20 times and forgetting it once is likely. The interceptor does it once for every `/fhir` route, including controllers that don't exist yet.

## 5. Code walkthrough

### [`fhir-path.ts`](../../apps/api/src/fhir/common/fhir-path.ts): shared rule

`isFhirPath()` moved here from the filter. Now the filter and the interceptor **can't disagree** about what a FHIR route is. One rule, one place, one test file (`/fhir` ✅, `/fhir/Patient` ✅, `/fhirfoo` ❌, `/api/fhir/Patient` ❌).

### [`fhir-content-type.interceptor.ts`](../../apps/api/src/fhir/common/fhir-content-type.interceptor.ts)

```ts
export const FHIR_JSON = 'application/fhir+json';

@Injectable()
export class FhirContentTypeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();

    if (!isFhirPath(http.getRequest<Request>().path)) {
      return next.handle();               // not FHIR: pass straight through
    }

    return next.handle().pipe(
      tap(() => {
        http.getResponse<Response>().type(FHIR_JSON);
      }),
    );
  }
}
```

| Part | Why |
|---|---|
| `@Injectable()` | Interceptors are providers: Nest creates them and could inject dependencies. (Filters use `@Catch()` instead.) |
| `implements NestInterceptor` | TypeScript checks we wrote `intercept` with the right signature. |
| `return next.handle()` for non-FHIR | **Always** return `next.handle()` (or something built on it). Return anything else and the handler never runs. |
| `tap(...)` not `map(...)` | We don't change the body, just a header. `tap` = side effect, value passes through untouched. `map` would replace the value. |
| `res.type(FHIR_JSON)` | Express sets `Content-Type`. Then Nest calls `res.json(body)`, and Express only sets `application/json` **if no type is set yet**. We checked this in the Nest 12 Express adapter source before relying on it. |
| `export const FHIR_JSON` | The filter imports it too, so the media type is written once. |

### [`app.module.ts`](../../apps/api/src/app.module.ts)

```ts
{ provide: APP_FILTER, useClass: FhirExceptionFilter },
{ provide: APP_INTERCEPTOR, useClass: FhirContentTypeInterceptor },
```

Same pattern and same reasons as `APP_FILTER` (Lesson 09): created by DI, and included in e2e tests.

## 6. Tests

| File | Kind | What it checks |
|---|---|---|
| [`fhir-path.spec.ts`](../../apps/api/src/fhir/common/fhir-path.spec.ts) | unit | 4 FHIR paths true, 4 others false |
| [`fhir-content-type.interceptor.spec.ts`](../../apps/api/src/fhir/common/fhir-content-type.interceptor.spec.ts) | unit | sets the type on `/fhir`, body untouched; nothing on `/api/health`; nothing when the handler throws; nothing until subscribed |
| [`test/fhir-common.e2e-spec.ts`](../../apps/api/test/fhir-common.e2e-spec.ts) | e2e | real app: `/fhir/Test` → 200 `application/fhir+json`; `/fhir/Test/missing` → 404 OperationOutcome; `/api/health` → `application/json` |

**The unit test's fake `CallHandler`:**

```ts
function handlerReturning(value: unknown): CallHandler {
  return { handle: () => of(value) };   // "the handler returned value"
}
const failing: CallHandler = {
  handle: () => throwError(() => new NotFoundException()),   // "the handler threw"
};
```

Then `await firstValueFrom(interceptor.intercept(context, handler))` subscribes and waits for the value, like Nest does.

**The test-only controller (e2e).** There's no real FHIR controller yet (Patient comes later this phase). So the e2e file declares one:

```ts
@Controller('fhir/Test')
class TestFhirController {
  @Get() ok() { return { resourceType: 'Patient', id: 'test' }; }
  @Get('missing') missing() { throw new NotFoundException('Patient/missing not found'); }
}

Test.createTestingModule({ imports: [AppModule], controllers: [TestFhirController] })
```

It exists only in the test. The real app never has `/fhir/Test`. This tests our filter and interceptor *together* through real HTTP.

**Does the test really test something?** We removed the `APP_INTERCEPTOR` line and re-ran: the success test **failed** (`application/json` instead of `application/fhir+json`). Put it back and all tests passed. A test that never fails proves nothing; this quick "break it on purpose" check is worth doing for new tests.

## 7. What we verified

Unit 64/64 ✅ (12 new) · e2e 7/7 ✅ (3 new) · break-it check ✅ · `tsc` ✅ · lint ✅ · `format:check` ✅ · build ✅

> **Revision: Observables are cold (lazy).** `next.handle()` returns an Observable, and nothing happens until someone subscribes. Nest subscribes for you. It's the same in Angular: `this.http.get(...)` sends nothing until `.subscribe()`. Our 4th unit test checks exactly that: no subscribe, no header.

> **Revision: `of`, `throwError`, `firstValueFrom`.** `of(x)` = an Observable that emits `x` and completes. `throwError(() => err)` = one that fails with `err`. `firstValueFrom(obs)` turns an Observable into a Promise of its first value, so you can `await` it in a test.

## Gotchas

- **Forgetting `return next.handle()`** means the route handler never runs and the request hangs or returns nothing.
- **`map` vs `tap`:** `map(() => something)` replaces the response body. Use `tap` for side effects.
- **The "after" part doesn't run on errors.** Error headers belong in the filter.
- **Interceptors don't run for unknown routes** (no handler matched). Only the filter sees `/fhir/Nope`.
- **We ignore `Accept` and `_format`.** Always FHIR JSON. Fine for this project, noted in FHIR_GUIDE.

## Exercise

1. **Timing interceptor.** Write a `LoggingInterceptor` that logs `GET /api/health 12ms` (hint: `const start = Date.now()` before, `tap(() => logger.log(...))` after). Apply it with `@UseInterceptors()` on `HealthController` only. Then remove it.
2. **`map` on purpose.** In the interceptor, temporarily change `tap` to `map(() => ({ hacked: true }))`. Run the e2e tests. Which fail and why? Undo.
3. **Break the order.** Move the `.type(FHIR_JSON)` line *before* `return next.handle()` (outside `tap`). Do the tests still pass? Is it still correct when the handler throws? (Hint: who sets the header then?)
4. **`@Header()`.** On a scratch branch, remove the interceptor and add `@Header('Content-Type', 'application/fhir+json')` to `TestFhirController.ok()`. Does the e2e test pass? What would you have to do for every future FHIR route?

## Check yourself

1. What's the difference between the "before" and "after" parts of an interceptor, and where is each in the code?
2. What does `next.handle()` return, and what happens if you don't return it?
3. Why `tap` and not `map` here?
4. Why do we need both the interceptor and the filter to set `Content-Type`?
5. Why does our header survive `res.json()`?
6. Why an interceptor instead of `@Header()` on each route?
7. How does the e2e test get a `/fhir` route when no FHIR controller exists yet?
8. Compare a Nest interceptor with an Angular `HttpInterceptor`: what's the same, what's different?
