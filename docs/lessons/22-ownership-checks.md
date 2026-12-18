# Lesson 22: Ownership checks (patients see only themselves)

**Date:** 2026-12-18
**Roadmap step:** Ownership checks in Patient service (patient sees only self)
**Files:** [`patient.service.ts`](../../apps/api/src/fhir/patient/patient.service.ts) · [`patient.controller.ts`](../../apps/api/src/fhir/patient/patient.controller.ts) · [`patient.service.spec.ts`](../../apps/api/src/fhir/patient/patient.service.spec.ts) · [`test/patient.e2e-spec.ts`](../../apps/api/test/patient.e2e-spec.ts)
**Docs:** https://docs.nestjs.com/security/authorization · https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/ · https://hl7.org/fhir/R4/security.html

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Ownership check** | "Is this *your* record?", asked after "may your role do this?" | `if (post.authorId !== session.user.id)` in a Next.js route handler |
| **IDOR** | Insecure Direct Object Reference: change the id in the URL and get someone else's data. | (none) |
| **BOLA** | Broken Object Level Authorization: OWASP's name for the same bug. Number 1 in its API Security Top 10 (2023). | (none) |

## 2. The idea

After Lesson 21, patient A could call `GET /fhir/Patient/<B's id>` and get B's record. A's token was valid, and the role `patient` was allowed. Nobody asked the third question:

| Question | Where | Failure |
|---|---|---|
| Who are you? | `JwtAuthGuard` | 401 |
| May your role do this? | `RolesGuard` | 403 |
| **Is it yours?** | **`PatientService`** | 403 |

**Why the service and not a guard?** For `Patient` a guard could do it, because the id is in the URL. For `GET /fhir/Appointment/:id` it can't: you must load the appointment to see whose it is, and loading data is the service's job. We keep all ownership checks in one kind of place. It also protects every caller of the service, not only this one route.

## 3. Code walkthrough

```ts
function assertMayAccess(id: string, user: AuthUser): void {
  if (user.role === 'patient' && user.patientId !== id) {
    throw new ForbiddenException('You can only access your own Patient record');
  }
}
```

The controller passes the user along, and the service checks first:

```ts
findById(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
  return this.patientService.findById(id, user);
}
```

- **`user` is a required parameter.** Forget it and the code doesn't compile. An optional one could be forgotten silently, and that's how this bug usually happens.
- **`patientId` comes from the signed token**, never from the body or the URL. The client can't change it.
- **The check runs before the query.** A gets 403 for B's id *and* for an id that doesn't exist. If unknown ids gave 404, the difference would tell A which ids are real.
- **A patient account without a `patientId`** (`null`) matches no id, so it's refused.

`create` has no check: only admins may call the route, and register uses it before any user exists. `search` is closed to patients by `@Roles()`.

> ⚠️ **Still open:** practitioners can read and search *all* patients. "Only patients they have appointments with" needs the Appointment table, so it's a Phase 3 item.

## 4. Tests

- Unit (+3): the owner can read and update; another patient, or one with no linked record, gets 403 and **Prisma is never called**.
- e2e (+3): A reads and updates A; A gets 403 on B and B is unchanged afterwards; an unknown id gives the same 403.

**Proved by breaking the code:** with the check disabled, the two "403" e2e tests fail.

## Try it yourself

In Swagger (`/docs`), register two patients. Authorize with A's token and read both `patientId`s: 200 for A, 403 for B.

## Gotchas

- **Order of errors on PUT:** a broken body gives 400 before the ownership check, because pipes run before the handler. That's fine: the 400 only describes the sender's own body.
- **Test with two users.** A test with one user can never find this bug.

## Exercise

1. Change the check to run *after* the query. Which test fails, and what does an attacker learn?
2. Write on paper the check for `GET /fhir/Appointment/:id`. What must you load first?
3. Why would `user?: AuthUser` (optional) be dangerous here?

## Check yourself

1. What are the three questions, and where is each one asked?
2. What is IDOR, in one sentence?
3. Why doesn't `RolesGuard` prevent it?
4. Why do B's id and an unknown id give the same answer?
5. Why may we trust `user.patientId`?
