# Lesson 21: Guards, `@Public()` and `@Roles()`

**Date:** 2026-12-18
**Roadmap steps:** `JwtAuthGuard` global + `@Public()` · `RolesGuard` + `@Roles()`
**Files:** [`src/auth/jwt.strategy.ts`](../../apps/api/src/auth/jwt.strategy.ts) · [`jwt-auth.guard.ts`](../../apps/api/src/auth/jwt-auth.guard.ts) · [`roles.guard.ts`](../../apps/api/src/auth/roles.guard.ts) · [`public.decorator.ts`](../../apps/api/src/auth/public.decorator.ts) · [`roles.decorator.ts`](../../apps/api/src/auth/roles.decorator.ts) · [`current-user.decorator.ts`](../../apps/api/src/auth/current-user.decorator.ts) · [`auth-user.ts`](../../apps/api/src/auth/auth-user.ts) · [`guards.spec.ts`](../../apps/api/src/auth/guards.spec.ts) · [`app.module.ts`](../../apps/api/src/app.module.ts) · [`patient.controller.ts`](../../apps/api/src/fhir/patient/patient.controller.ts) · [`test/access.e2e-spec.ts`](../../apps/api/test/access.e2e-spec.ts) · [`test/auth-helper.ts`](../../apps/api/test/auth-helper.ts)
**Docs:** https://docs.nestjs.com/guards · https://docs.nestjs.com/recipes/passport#implementing-passport-jwt · https://docs.nestjs.com/fundamentals/execution-context#reflection-and-metadata · https://docs.nestjs.com/custom-decorators#param-decorators · https://hl7.org/fhir/R4/security.html

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Guard** | A class with `canActivate()`. It decides whether a request may reach the handler. | Angular `CanActivate`; an auth check in Next.js `middleware.ts` |
| **Authentication** | "Who are you?" Failure = **401 Unauthorized**. | Is there a session? |
| **Authorization** | "Are you allowed to do this?" Failure = **403 Forbidden**. | Does this session have the right role? |
| **Passport** | A Node library with one plug-in per login method. | (none; NextAuth's "providers" are close) |
| **Strategy** | One Passport plug-in. Ours, `passport-jwt`, checks Bearer tokens. | A NextAuth provider |
| **Bearer token** | Whoever holds ("bears") it gets in, like a cinema ticket. Sent as `Authorization: Bearer <token>`. | What an Angular `HttpInterceptor` adds |
| **Metadata** | A label attached to a class or method. It does nothing until someone reads it. | `data: { roles: ['admin'] }` in an Angular route |
| **`Reflector`** | The Nest service that reads those labels. | Reading `route.data['roles']` |
| **`APP_GUARD`** | Registers a guard for every route in the app. | (none; like a guard on the root route) |
| **Param decorator** | Your own `@Something()` for a handler argument. | A custom hook such as `useCurrentUser()` |

401's official name, "Unauthorized", is misleading: it really means "not authenticated".

## 2. The idea

An Angular guard is for the **user interface**. Anyone can skip it by calling the API with curl. A Nest guard runs on the **server**, so it's the one that protects the data.

The path of a request:

```
request
  → middleware            (body parser)
  → JwtAuthGuard          who are you?      no valid token → 401
  → RolesGuard            may your role?    wrong role     → 403
  → interceptors, pipes   (body validation  → 400)
  → handler → service     (not found        → 404)
```

Guards come **before** pipes. So a stranger who posts a broken body gets 401, not a helpful list of what our API expects.

**Closed by default.** We could have put a guard on each controller, but then one forgotten line means an open route with patient data. With a global guard, a forgotten `@Public()` means a locked route. Somebody complains, and nothing leaks.

## 3. Code walkthrough

### The strategy: checking the token

```ts
super({
  jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
  secretOrKey: config.get('JWT_SECRET', { infer: true }),
  algorithms: ['HS256'],
  ignoreExpiration: false,
});

validate(payload: JwtPayload): AuthUser {
  return { userId: payload.sub, role: payload.role, patientId: payload.patientId };
}
```

Passport finds the token, checks the signature and checks `exp`. Only then does it call `validate()`, and the return value becomes `request.user`.

`algorithms: ['HS256']` matters because the token's header names its own algorithm. A famous attack sends `"alg": "none"` and no signature. We fix the list ourselves and never let the token choose.

Nobody injects `JwtStrategy`. Listing it in `AuthModule`'s `providers` makes Nest create it, and its constructor registers it with Passport as `"jwt"`.

### The labels

```ts
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
```

That's all of it. They protect nothing on their own. `Role` is the Prisma enum type, so `@Roles('docter')` doesn't compile.

### The guards: reading the labels

```ts
const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [
  context.getHandler(), // the method
  context.getClass(),   // the controller
]);
if (isPublic) return true;
return super.canActivate(context); // Passport: set request.user or throw 401
```

`getAllAndOverride` returns the first label it finds: method first, then class. So `@Roles('admin')` on a controller covers every method, and one method can replace it with its own.

`RolesGuard` is the same pattern: read the list, compare it with `request.user.role`. No `@Roles()` at all means "any logged-in user".

### Global registration: order matters

```ts
{ provide: APP_GUARD, useClass: JwtAuthGuard },
{ provide: APP_GUARD, useClass: RolesGuard },
```

They run top to bottom. `RolesGuard` needs the `request.user` that `JwtAuthGuard` sets.

### `@CurrentUser()` and `GET /api/auth/me`

```ts
@Get('me')
me(@CurrentUser() user: AuthUser): Promise<MeResponse>
```

It's `request.user`, but typed and without `@Req()`. `/me` is the only place that checks the account in the database. If it was deleted, the answer is 401.

### Who may call what

| Route | patient | practitioner | admin |
|---|---|---|---|
| `POST /fhir/Patient` | ✗ | ✗ | ✓ |
| `GET /fhir/Patient` (search) | ✗ | ✓ | ✓ |
| `GET /fhir/Patient/:id` | ✓ | ✓ | ✓ |
| `PUT /fhir/Patient/:id` | ✓ | ✗ | ✓ |

> ⚠️ **Known gap (closed in [Lesson 22](22-ownership-checks.md)).** This checks the *role*, not *whose* record it is. At the end of this lesson, patient A can still read and update patient B if they know the id. The check for that goes into `PatientService`. This class of bug is number 1 in the OWASP API Security Top 10: **Broken Object Level Authorization**.

## 4. Tests

- `guards.spec.ts` (10): real decorators on small fake controllers. Label on the method, on the class, and a method replacing its class.
- `auth.service.spec.ts` (+2): `me()` returns the account, or 401 if it's gone.
- `test/access.e2e-spec.ts` (22): public routes; 401 in both error formats; five bad tokens (garbage, expired, wrong secret, changed payload, `alg: none`); and the role table above, all 12 combinations.
- `test/auth-helper.ts`: `loginAs(app, 'admin')` returns a supertest client that sends a token with every request. `patient.e2e-spec.ts` now uses it.

**A trick in the role table:** an allowed role sends an empty body and gets **400**; a refused role sends the same request and gets **403**. Nothing is written to the database, and it proves that guards run before validation.

**We proved the tests work by breaking the code.** Swapping the two `APP_GUARD` lines made 14 tests fail. Setting `ignoreExpiration: true` made exactly the "expired" test fail.

## Try it yourself

1. Open http://localhost:3001/docs and call `GET /fhir/Patient/{id}`. You get a 401 OperationOutcome.
2. Register under **Auth** and copy the `accessToken`. Click **Authorize** (top right) and paste it, without the word `Bearer`.
3. Call `GET /api/auth/me`. Then read `/fhir/Patient/{id}` with your own `patientId`: 200.
4. Call the search `GET /fhir/Patient`: 403, because you're a patient.

## Gotchas

- **New route? It needs a token automatically.** Add `@Roles()` too, or *every* logged-in user can call it.
- **Unknown URLs give 404, not 401.** Guards run only for routes that exist.
- **Swagger (`/docs`) stays open.** It isn't a controller, so guards never see it.
- **A role change takes up to 1 hour to apply.** The role is inside the token, and the guards don't ask the database. A deleted user's token also works until `exp`, except on `/me`. That's the price of stateless auth.
- **Your old curl commands for `/fhir/Patient` now need** `-H "Authorization: Bearer <token>"`.
- **There's no admin account yet.** The seed script (later in Phase 2) creates one.

## Exercise

1. Remove `@Public()` from `login`. What happens when you log in, and why is that a deadlock? Put it back.
2. Write on paper the status code for each: (a) no token and a broken body on `POST /fhir/Patient`; (b) a patient token and a broken body; (c) an admin token and a broken body.
3. Set `JWT_EXPIRES_IN=10s` in `.env`, restart, log in, and call `/me` twice, 15 seconds apart.
4. Register two patients. With A's token, read B's record. `RolesGuard` lets you through, so what stops you? Find the line, then read Lesson 22.

## Check yourself

1. What's the difference between 401 and 403?
2. Why isn't an Angular guard enough to protect data?
3. What does `@Roles('admin')` do if `RolesGuard` isn't registered?
4. Why does the order of the two `APP_GUARD` lines matter?
5. Why is "global guard + `@Public()`" safer than a guard on each controller?
6. When does Passport call `validate()`?
7. Why do we fix `algorithms: ['HS256']`?
8. Why can't `RolesGuard` stop patient A from reading patient B?
