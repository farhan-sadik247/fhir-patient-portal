# Lesson 20: Register, login and JWT

**Date:** 2026-12-17
**Roadmap step:** Register (patient) and login, JWT
**Files:** [`src/auth/auth.schema.ts`](../../apps/api/src/auth/auth.schema.ts) · [`auth.service.ts`](../../apps/api/src/auth/auth.service.ts) · [`auth.service.spec.ts`](../../apps/api/src/auth/auth.service.spec.ts) · [`auth.controller.ts`](../../apps/api/src/auth/auth.controller.ts) · [`auth.module.ts`](../../apps/api/src/auth/auth.module.ts) · [`src/config/env.schema.ts`](../../apps/api/src/config/env.schema.ts) · [`patient.service.ts`](../../apps/api/src/fhir/patient/patient.service.ts) · [`users.service.ts`](../../apps/api/src/users/users.service.ts) · [`test/auth.e2e-spec.ts`](../../apps/api/test/auth.e2e-spec.ts)
**Docs:** https://docs.nestjs.com/security/authentication#jwt-token · https://docs.nestjs.com/techniques/configuration#async-configuration · https://jwt.io/introduction · https://datatracker.ietf.org/doc/html/rfc7519#section-4.1 · https://www.prisma.io/docs/orm/prisma-client/queries/transactions#interactive-transactions · https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html#authentication-and-error-messages

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **JWT** | JSON Web Token: `header.payload.signature`, each part base64url. The server signs it; anyone can read it. | The token an Angular `HttpInterceptor` adds as `Authorization: Bearer ...` |
| **Claim** | A field in the payload. Standard ones: `sub` (who), `iat` (issued at), `exp` (expires at). | (none) |
| **HMAC signature (HS256)** | A checksum made with a secret key. Change one byte of the payload and it no longer matches. | (none) |
| **Stateless auth** | The server stores no session; the signed token itself is the proof. | (none; like a signed cookie) |
| **`registerAsync` + `useFactory` + `inject`** | Build a module's options with a function that gets injected services (here `ConfigService`). | A provider with `useFactory` + `deps` |
| **Interactive transaction** | `prisma.$transaction(async (tx) => { ... })`: every query made with `tx` is in one BEGIN ... COMMIT; a throw rolls all of them back. | (none) |
| **Rollback** | Undoing every change of a transaction because one step failed. | (none) |
| **User enumeration** | Finding out which emails have accounts, from different messages or different response times. | (none) |
| **`@HttpCode()`** | Sets a route's success status (`@Post` defaults to 201). | `NextResponse.json(body, { status: 200 })` |

## 2. What a JWT is (and isn't)

```
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9 . eyJzdWIiOiIwYjdl...LCJleHAiOjE3...fQ . 3q2-7w...
   header {"alg":"HS256","typ":"JWT"}      payload {"sub","role","patientId","iat","exp"}     signature
```

- **Signed, not encrypted.** Paste a token into https://jwt.io and you can read the payload. So the payload has ids and the role only: **never** medical data, never the password.
- **The signature is the security.** It's `HMAC-SHA256(header.payload, JWT_SECRET)`. Without the secret, nobody can make a token the server accepts. That's why `JWT_SECRET` must be long, random, only in `.env`, and has **no default** in `env.schema.ts`.
- **Stateless.** The server doesn't remember logins. It checks the signature and `exp` on each request (next lesson). The flip side: you can't "log out" a token before `exp`. That's one reason ours lives only **1 hour**.

Our payload:

```ts
{ sub: user.id, role: 'patient', patientId: '3f2b...', iat: 1766..., exp: 1766... }
```

`iat` and `exp` are added by `@nestjs/jwt` from `JWT_EXPIRES_IN`.

## 3. Code walkthrough

### Config: `JWT_SECRET` and `JWT_EXPIRES_IN`

```ts
JWT_SECRET: z.string().min(32, { error: 'must be at least 32 characters (use a random value)' }),
JWT_EXPIRES_IN: z
  .templateLiteral([z.number(), z.enum(['s', 'm', 'h', 'd'])])
  .refine((value) => /^[1-9]\d*[smhd]$/.test(value), { error: '...' })
  .default('1h'),
```

`@nestjs/jwt` types `expiresIn` as `` `${number}h` | `${number}m` | ... ``, not `string`. Zod 4's `z.templateLiteral` produces exactly that type, so no `as` cast is needed. It ignores number checks inside the template (`-1h` passed in a quick test), so the regex does the real check.

A random secret was added to your local `.env`. Make a new one with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

### `JwtModule.registerAsync`

```ts
JwtModule.registerAsync({
  inject: [ConfigService],
  useFactory: (config: ConfigService<Env, true>) => ({
    secret: config.get('JWT_SECRET', { infer: true }),
    signOptions: { expiresIn: config.get('JWT_EXPIRES_IN', { infer: true }) },
  }),
}),
```

Why not `JwtModule.register({ secret: process.env.JWT_SECRET })`? Because that runs when the file is **imported**, maybe before `ConfigModule` has loaded and validated `.env`. `registerAsync` waits: Nest builds `ConfigService` first, then calls the factory with it. It's the same order of operations as Angular DI resolving `deps` before calling `useFactory`.

### Register: one transaction across two services

```ts
const user = await this.prisma.$transaction(async (tx) => {
  const patient = await this.patientService.create(toFhirPatient(input), tx);
  return this.usersService.create({ ..., role: 'patient', patientId: patient.id }, tx);
});
```

Both services got an optional last parameter:

```ts
async create(patient: FhirPatient, db: Prisma.TransactionClient = this.prisma)
```

Called normally, `db` is the usual client. Called with `tx`, the query joins the transaction. The services don't need to know who's calling, and `PatientController` didn't change.

**What the transaction buys us.** If the email is taken, `UsersService.create` throws a 409 *after* the Patient insert. Prisma sees the throw, sends `ROLLBACK`, and the Patient row disappears. Without it, every failed sign-up would leave an orphan Patient.

**We proved the test works by breaking the code.** We removed `tx` from the Patient create and ran the e2e test: "rolls back the Patient (no orphan)" **failed**. Then we put it back. A test you've never seen fail might not be testing anything.

One trade-off: password hashing (~0.1 s) happens inside the transaction, so one DB connection is held a bit longer. That's fine at our scale. A busy system would hash first, outside the transaction.

### Login: give attackers nothing

```ts
const user = await this.usersService.findByEmailForLogin(input.email);
if (!user) {
  await this.verifyAgainstDummy(input.password);
  throw new UnauthorizedException(INVALID_LOGIN);
}
if (!(await verifyPassword(user.passwordHash, input.password))) {
  throw new UnauthorizedException(INVALID_LOGIN);
}
```

- **Same message** for "no such email" and "wrong password". Otherwise the login form tells anyone which emails are registered, which is a privacy leak for a health portal.
- **Same time.** A real check spends ~0.1 s in argon2. Returning instantly for unknown emails would reveal them by timing. `verifyAgainstDummy` spends the same time on a throwaway hash (made once, on first use).
- The login schema doesn't check email **format**, for the same reason: any wrong input → the same 401.

Register *does* reveal that an email is taken (409). That's unavoidable for a sign-up form. The usual fix is "check your inbox" emails, which we don't have yet.

### The controller

```ts
@Post('register')            // 201 (Nest's default for POST)
register(@Body({ schema: registerSchema }) body: RegisterInput)

@HttpCode(HttpStatus.OK)     // 200: login creates nothing with a URL
@Post('login')
login(@Body({ schema: loginSchema }) body: LoginInput)
```

These routes are under `/api`, so errors are Nest's normal JSON (`{ statusCode, message, error }`), not OperationOutcome. Validation reuses Lesson 18's global pipe; the register schema reuses `fhirString`, `fhirDate` and `GENDERS` from the Patient schema, so a sign-up can't create a Patient the FHIR API would reject.

### Password rules

12 to 128 characters, nothing else. Current guidance (NIST SP 800-63B, OWASP) says length beats "one digit and one symbol" rules, which just produce `Password1!`. The maximum stops someone burning CPU with a huge "password". Passwords are never trimmed.

## 4. Tests

- `env.schema.spec.ts` (+2): `JWT_SECRET` missing or short → fail; `JWT_EXPIRES_IN` defaults to `1h` and rejects `1 hour`, `1.5h`, `0h`, `-1h`, `1H`.
- `auth.service.spec.ts` (6): fake services, **real** `JwtService`. Both creates get the **same** `tx`; the token decodes to the right claims with `exp - iat = 3600`; a 409 passes through; the right password gives a token; wrong password and unknown email give the same 401.
- `test/auth.e2e-spec.ts` (6): real HTTP and DB. Register → 201; the token verifies; the Patient is readable at `/fhir/Patient/:id`; the email is stored lowercase; the password is never echoed. A duplicate email → 409 and **no orphan Patient**. A bad body → 400 listing 5 fields. Login works in any email case. Same 401 body for both failure kinds. Missing field → 400.

## Try it yourself

```bash
npm run start:dev
curl.exe -X POST http://localhost:3001/api/auth/register -H "Content-Type: application/json" -d "{\"email\":\"me@example.com\",\"password\":\"my long passphrase\",\"given\":\"Test\",\"family\":\"User\",\"gender\":\"other\",\"birthDate\":\"1990-01-01\"}"
curl.exe -X POST http://localhost:3001/api/auth/login -H "Content-Type: application/json" -d "{\"email\":\"me@example.com\",\"password\":\"my long passphrase\"}"
```

Paste the `accessToken` into https://jwt.io. Read the payload, and look at `exp`. Change one character in the payload part and watch the signature become invalid (enter your `JWT_SECRET` in the verify box; it's a test secret, but never paste a production one).

Or use Swagger at `/docs` → **Auth**.

## Gotchas

- **The app won't start without `JWT_SECRET`** (32+ characters). New clone: copy `.env.example`, then generate a secret.
- **A JWT is readable by anyone.** No medical data, no secrets in the payload.
- **Tokens can't be revoked before `exp`.** Keep them short. Refresh tokens or a deny-list come later if needed.
- **`@Post` returns 201 by default.** Use `@HttpCode(HttpStatus.OK)` for actions like login.
- **Pass `tx`, not `this.prisma`, inside `$transaction`.** A query made with the normal client runs *outside* the transaction and won't be rolled back. That's exactly what our "break it" check showed.
- **Deleting test data in order:** `User` before `Patient`, because of `onDelete: Restrict`.
- **No rate limit on login yet.** Someone can still try many passwords; argon2 slows them down, and `@nestjs/throttler` is a later step.

## Exercise

1. Remove `await this.verifyAgainstDummy(...)` and time a login with an unknown email vs a known one (`curl.exe -w "%{time_total}\n" ...`). What do you see? Put it back.
2. Change `JWT_EXPIRES_IN` to `10s` in `.env`, restart, log in, and verify the token on jwt.io after 15 seconds. (Next lesson's guard will reject it.)
3. Write on paper what happens, step by step, in Postgres when register gets a duplicate email (BEGIN, INSERT Patient, INSERT User fails, ROLLBACK).
4. Why does `toFhirPatient` (in auth) not set `id`? Who sets it?
5. Add `email` as a `telecom` entry in `toFhirPatient`. What problem appears later if the user changes their login email?

## Check yourself

1. What are the three parts of a JWT, and which one makes it trustworthy?
2. Why must the payload never contain medical data?
3. Why `registerAsync` with `useFactory` instead of `register({ secret: process.env.JWT_SECRET })`?
4. What does the `tx` parameter change in `PatientService.create`? What happens if you forget to pass it?
5. How did we prove the rollback test actually tests something?
6. Name the two ways login could leak whether an email is registered, and how we closed each.
7. Why does login answer 200 and register 201?
8. Why is the token valid for only 1 hour?
