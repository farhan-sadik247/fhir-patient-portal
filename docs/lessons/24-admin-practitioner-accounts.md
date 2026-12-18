# Lesson 24: Admin creates practitioner accounts

**Date:** 2026-12-18
**Roadmap step:** Admin endpoint to create practitioner accounts
**Files:** [`src/admin/`](../../apps/api/src/admin/) · [`practitioner.service.ts`](../../apps/api/src/fhir/practitioner/practitioner.service.ts) · [`practitioner.module.ts`](../../apps/api/src/fhir/practitioner/practitioner.module.ts) · [`test/admin.e2e-spec.ts`](../../apps/api/test/admin.e2e-spec.ts)
**Docs:** https://docs.nestjs.com/modules#shared-modules · https://docs.nestjs.com/guards#setting-roles-per-handler · https://www.prisma.io/docs/orm/prisma-client/queries/transactions#interactive-transactions

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Provisioning** | Creating an account *for* someone, instead of them signing up. | Inviting a user in an admin panel |
| **Orchestrating service** | A service with almost no logic of its own: it calls other services in the right order. | An Angular facade service |
| **Class-level decorator** | `@Roles('admin')` above the class covers every route in it. | `canActivate` on a parent route |
| **Shared module** | A module that `exports` a provider so other modules can inject it. | `NgModule` `exports` |

## 2. The idea

Patients sign themselves up. Doctors must not: anyone could claim to be a doctor and then read patient data. So an admin creates them.

A doctor needs two rows: a `Practitioner` (the public profile) and a `User` (the login). One without the other is broken, so both go into **one transaction**, as in Lesson 20.

## 3. Code walkthrough

### Admin-only, for the whole class

```ts
@Roles('admin')
@Controller('api/admin')
export class AdminController { ... }
```

`RolesGuard` looks at the method first, then at the class (`getAllAndOverride`, Lesson 21). Any route we add here later is admin-only from the start.

### One service calls two others

```ts
const user = await this.prisma.$transaction(async (tx) => {
  const practitioner = await this.practitionerService.create(toFhirPractitioner(input), tx);
  return this.usersService.create({ ..., role: 'practitioner', practitionerId: practitioner.id }, tx);
});
```

If the email is taken, `UsersService` throws a 409, and Postgres undoes the doctor too.

To inject `PractitionerService` here, two lines are needed: `exports: [PractitionerService]` in `PractitionerModule`, and `imports: [PractitionerModule]` in `AdminModule`. Forget one, and Nest stops at startup with "can't resolve dependencies".

### The role is never in the body

`role: 'practitioner'` is written in our code. If we read it from the request, one wrong schema change could let somebody create an admin. The schema is a plain `z.object`, so a `role` field in the body is simply dropped.

### What comes back

`{ id, email, role, practitionerId }`. No token, because the admin isn't logging in as the doctor. No password, ever.

> ⚠️ **Known limit.** The admin chooses the first password and therefore knows it. The fix is a "change password" endpoint or an emailed invite link. Neither exists yet.

## 4. Tests

- Unit (+5): both creates get the same `tx`; a 409 passes through; the form → FHIR mapping with and without the optional fields; `PractitionerService.create` uses the `tx`.
- e2e (6): the new doctor **really logs in**, reads their profile and edits it; a taken email gives 409 and no extra doctor; 403 for patients and doctors; 401; 400 with every problem.

**Proved by breaking the code:** without `tx` in the practitioner create, the "no half-created doctor" test fails.

## Try it yourself

There's no admin account yet (the seed script is next). Until then, make yourself one:

1. Register a normal user in Swagger.
2. In `npx prisma studio`, open `User` and change that row's `role` to `admin`.
3. Log in **again**: the old token still says `patient`.
4. Click Authorize, then call `POST /api/admin/practitioners`.

## Gotchas

- **A role change needs a new login.** The role is inside the token (Lesson 21).
- **409, not 400, for a taken email.** The body is valid; it conflicts with what's already stored.
- **Import the module, not the service.** Putting `PractitionerService` in `AdminModule`'s own `providers` also works, but creates a second copy of it.

## Exercise

1. Send `"role": "admin"` in the body. What role does the new account get, and which line decides it?
2. Remove `exports` from `PractitionerModule` and read the startup error. Put it back.
3. Design `POST /api/auth/change-password` on paper. Which fields does it need, and why should it ask for the old password?

## Check yourself

1. Why can't doctors register themselves?
2. Why one transaction?
3. Why doesn't the response include a token?
4. What does a class-level `@Roles()` protect you from?
5. Which two module lines make `PractitionerService` available in `AdminService`?
