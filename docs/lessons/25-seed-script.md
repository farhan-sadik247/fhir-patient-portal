# Lesson 25: Seed script with fake users

**Date:** 2026-12-18
**Roadmap step:** Seed script with fake users (last step of Phase 2)
**Files:** [`prisma/seed.ts`](../../apps/api/prisma/seed.ts) · [`prisma/seed/seed-data.ts`](../../apps/api/prisma/seed/seed-data.ts) · [`prisma/seed/seed-env.ts`](../../apps/api/prisma/seed/seed-env.ts) · [`prisma.config.ts`](../../apps/api/prisma.config.ts)
**Docs:** https://www.prisma.io/docs/orm/prisma-migrate/workflows/seeding · https://www.prisma.io/docs/orm/prisma-client/queries/relation-queries#nested-writes · https://docs.nestjs.com/standalone-applications

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Seeding** | Filling a database with starting data, so a fresh clone is usable at once. | Mock data for `json-server`, but in the real database |
| **Idempotent** | Running it twice gives the same result as running it once. | Like `PUT`, unlike `POST` |
| **`tsx`** | A tool that runs a `.ts` file directly, with no build step. It does **not** check types. | What `next dev` does for you behind the scenes |
| **Nested write** | One Prisma call that creates a row *and* its related row, in one transaction. | (none) |
| **Standalone script** | Code that uses parts of the app without starting the server. | A Node script that imports from your `lib/` folder |

## 2. The idea

`npm run seed` creates 1 admin, 3 doctors and 10 patients, each with a login. It also solves a chicken-and-egg problem: only an admin can create doctors (Lesson 24), and no endpoint creates admins.

The chain is: `npm run seed` → `prisma db seed` → the `seed` command in `prisma.config.ts` → `tsx prisma/seed.ts`.

## 3. Code walkthrough

### No Nest, so no dependency injection

The script creates its own client with `new PrismaClient(...)`. Nobody injects it.

It can still reuse `toPatientData`, `toPractitionerData` and `hashPassword`, because we wrote those as **plain functions** (Lessons 12 and 19). That matters: the mapper fills the search columns. Hand-written inserts could forget them, and then the patient exists but no search finds them.

Why not start Nest and use `UsersService`? Nest has a way (`NestFactory.createApplicationContext`), but it finds constructor dependencies through type metadata that `tsx` doesn't produce. Plain functions are enough here.

### Safe to run twice

```ts
const existing = await prisma.user.findUnique({ where: { email: user.email }, ... });
if (existing) return false;
```

The **email** is the key. An existing account is skipped, not overwritten, so your own changes to a seeded patient survive.

Lesson 19 said "never find, then create", because two requests can arrive together. Here one person runs one script. If it ever did race, the unique index would still stop the duplicate.

### Nested write

```ts
{ email, role: 'patient', patient: { create: toPatientData(resource) } }
```

Prisma inserts the `Patient`, then the `User` with its `patientId`, in one transaction. It's the same guarantee as `$transaction` in Lesson 20, with less code. Register can't use it, because there the work is split over two services.

### Refusing to run on a real server

An admin account with a known password is an open door. So `readSeedEnv()` stops the script when:

1. `NODE_ENV` is `production`, or
2. the database host isn't `localhost`.

The second check is the stronger one: `NODE_ENV` is easy to forget, but the host says where the rows really go. The error shows only the host, because the full URL contains the database password.

### The password

`SEED_PASSWORD` in `.env`, with a dev value in `.env.example`. It isn't in `envSchema`: the API never needs it, so the API shouldn't require it.

## 4. Tests

- Unit (+19): every seed person passes the same Zod schema as an API request; emails are unique; the refusals and bad passwords.
- By hand: the first run created 14 users, the second created 0. Admin, doctor and patient all logged in through the API.

## Try it yourself

```bash
cd apps/api
npm run seed
npm run seed        # "0 users created, 14 already there"
```

Then open http://localhost:3001/docs and log in. The password is `SEED_PASSWORD` from your `.env`.

| Role | Email |
|---|---|
| admin | `admin@portal.test` |
| practitioner | `dr.nusrat.karim@portal.test` |
| patient | `rahim.hossain@portal.test` |

As the admin, search `GET /fhir/Patient?family=hossain`. Do the same as Rahim: 403.

## Gotchas

- **Changing `SEED_PASSWORD` doesn't change existing accounts.** They are skipped. Delete the user first, then seed again.
- **`prisma migrate dev` and `migrate reset` don't seed** in Prisma 7. Older tutorials say they do.
- **`tsx` doesn't check types.** `npx tsc --noEmit` does, and it covers `prisma/` too.
- **Seed one hash at a time.** Each argon2 hash uses 64 MiB, so 14 at once would need almost 1 GB.

## Exercise

1. Add an 11th patient to `seed-data.ts` and run the seed. How many users are created?
2. Give that patient the birth date `1990-02-30`. What does `npm test` say? What would the seed have done?
3. Change "skip" to "overwrite" on paper (`upsert`). What would you lose, and when would it be better?

## Check yourself

1. Why is the seed idempotent, and which column makes it so?
2. Why can the script use `hashPassword` without Nest?
3. What goes wrong if you insert a patient without `toPatientData`?
4. Why check the database host as well as `NODE_ENV`?
5. Why is `SEED_PASSWORD` not in `envSchema`?
