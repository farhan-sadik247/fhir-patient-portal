# Lesson 19: Users and password hashing

**Date:** 2026-12-17
**Roadmap step:** User model, password hashing (first Phase 2 item)
**Files:** [`prisma/schema.prisma`](../../apps/api/prisma/schema.prisma) · [`prisma/migrations/20261217144210_add_user/`](../../apps/api/prisma/migrations/20261217144210_add_user/migration.sql) · [`src/users/password.ts`](../../apps/api/src/users/password.ts) · [`password.spec.ts`](../../apps/api/src/users/password.spec.ts) · [`src/users/users.service.ts`](../../apps/api/src/users/users.service.ts) · [`users.service.spec.ts`](../../apps/api/src/users/users.service.spec.ts) · [`src/users/users.module.ts`](../../apps/api/src/users/users.module.ts) · [`test/users.e2e-spec.ts`](../../apps/api/test/users.e2e-spec.ts) · [ADR-013](../DECISIONS.md)
**Docs:** https://docs.nestjs.com/security/encryption-and-hashing · https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html · https://github.com/ranisalt/node-argon2 · https://www.prisma.io/docs/orm/prisma-schema/data-model/relations/one-to-one-relations · https://www.prisma.io/docs/orm/prisma-client/queries/excluding-fields · https://www.prisma.io/docs/orm/reference/error-reference#p2002

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Hash (one-way)** | A function you can't run backwards. We store `hash(password)` and compare hashes at login. | (none) |
| **Encryption** | Reversible with a key. **Wrong** for passwords: whoever gets the key gets every password. | (none) |
| **Salt** | Random bytes mixed into each hash, so equal passwords give different hashes and precomputed tables are useless. | (none) |
| **Cost factor** | Settings that make one hash deliberately slow and memory-hungry, so guessing at scale is too. | (none) |
| **argon2id** | The password hash OWASP recommends first (memory-hard: GPUs can't cheat with lots of cheap cores). | (none) |
| **Constant-time compare** | Comparing in a way that takes the same time whether the first or the last byte differs, so timing leaks nothing. | (none) |
| **Prisma `enum`** | A fixed list of values; becomes a Postgres `ENUM` type, so the database rejects anything else. | A TypeScript string union, enforced by the DB |
| **One-to-one relation** | `User.patientId` points to one `Patient`, and `@unique` makes sure no two users point to the same one. | (none) |
| **`omit`** | Prisma query option that leaves fields out of the result. | `Omit<T, 'field'>`, but at runtime |
| **P2002** | Prisma error: a unique index rejected the row. | (none) |

## 2. Why hashes, and why slow ones

Imagine the `User` table leaks (a backup, an SQL injection somewhere). What does the attacker get?

| Stored | What the attacker can do |
|---|---|
| plain password | log in as everyone, and try the same password on their email |
| encrypted password | the same, once they find the key (it's on the same server) |
| fast hash (SHA-256) | try **billions** of guesses per second on a GPU; common passwords fall in minutes |
| SHA-256 without salt | one lookup in a precomputed table cracks every user with that password |
| **argon2id (salted, slow, memory-hard)** | a few guesses per second per CPU core, and each guess needs 64 MiB, so GPUs don't help much |

So "slow" is the feature. 0.1 s per login is nothing to a user, but it's a lot when you need a billion tries.

## 3. Why argon2 and not bcrypt ([ADR-013](../DECISIONS.md))

- OWASP lists **argon2id first**; bcrypt is the fallback for older systems.
- bcrypt only uses the **first 72 bytes** of a password. Two long passphrases with the same start are "the same password". We have a test for this.
- The native `bcrypt` package downloads its binary in an **install script**, and npm 11 blocks unapproved install scripts (you've seen the `allowScripts` warnings). `argon2` ships prebuilt binaries inside the package. It printed the same warning, but it still works, because nothing needs to run at install. We checked with a real hash on your machine.

## 4. Code walkthrough

### The model

```prisma
enum Role {
  patient
  practitioner
  admin
}

model User {
  id           String   @id @default(uuid()) @db.Uuid
  email        String   @unique
  passwordHash String
  role         Role
  patientId String?  @unique @db.Uuid
  patient   Patient? @relation(fields: [patientId], references: [id], onDelete: Restrict)
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}
```

- `enum Role` becomes `CREATE TYPE "Role" AS ENUM (...)`. Even a hand-written `INSERT ... 'doctor'` fails (the e2e test tries it).
- Lowercase values match the role names in CLAUDE.md and the API spec, so they can go into a JWT as they are.
- `patientId String? @unique` makes this a **one-to-one**: at most one account per patient. `?` because admins and practitioners have no Patient.
- `onDelete: Restrict` means Postgres refuses to delete a Patient that still has an account. We don't delete clinical data anyway (ADR-007).
- `Patient` gets `user User?`: no column, just the other side, so Prisma can query `patient.user`.

### `password.ts`: two functions

```ts
const HASH_OPTIONS = { type: argon2id, memoryCost: 64 * 1024, timeCost: 3, parallelism: 4 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, HASH_OPTIONS);
}
export function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  return verify(passwordHash, password);
}
```

The result looks like:

```
$argon2id$v=19$m=65536,t=3,p=4$+k23eZTpz4Tk3oCzDS49uQ$NA0+FCfaMr/cRBsZ2KnznwDPeHkjKUWZ6wuRBj8SWho
 algorithm  ver  settings        salt (random)          hash
```

Everything `verify` needs is in that string. That's why there's no separate `salt` column, and why we could raise the settings later without breaking old hashes.

### `UsersService`: the hash never leaves

```ts
export type PublicUser = Omit<UserRow, 'passwordHash'>;
const WITHOUT_HASH = { passwordHash: true } as const;

return await this.prisma.user.create({ data: {...}, omit: WITHOUT_HASH });
```

`omit` removes the field **from the query result itself**, not just from the TypeScript type. `create` and `findById` return a `PublicUser`. Only `findByEmailForLogin` returns the hash, and its name says who should call it (`AuthService`, next step).

### Duplicates: let the database decide

```ts
} catch (error) {
  const index = uniqueViolationIndex(error);
  if (index === 'User_email_key') throw new ConflictException('An account with this email already exists');
  if (index === 'User_patientId_key') throw new ConflictException('This patient already has an account');
  throw error;
}
```

Why not "`findByEmail`, then `create` if missing"? Two sign-ups at the same moment could both see "missing". It's the same race as Lesson 13's read-then-write. The unique index is checked inside Postgres, atomically, so it's the only reliable check.

**A gotcha we found by testing against the real database.** Most tutorials read `error.meta.target` to see which field was duplicated. With Prisma 7's **driver adapter**, there is no `meta.target`. The index name is here instead:

```
meta.driverAdapterError.cause.constraint.index  →  "User_email_key"
```

`uniqueViolationIndex()` reads it, and the e2e test checks it for real.

### Email normalisation

`" Rahim@Example.COM "` → `"rahim@example.com"` before saving and before looking up. Without it, the unique index treats the two spellings as different accounts. (Strictly, the part before `@` may be case-sensitive by the email standard, but no real provider treats it that way.)

### A module with no controller

`UsersModule` only provides and exports `UsersService`. Nothing is reachable over HTTP. `AuthModule` will import it next step, the same way `PatientModule` exports `PatientService`.

## 5. Tests

- `password.spec.ts` (4): uses real argon2. The output has the expected format and doesn't contain the password. The same password gives two different hashes (the salt). A wrong password fails. And the 72-byte check: a 100-character password and a different password with the same first 72 characters must **not** match.
- `users.service.spec.ts` (7): fake Prisma. Email is normalised; the hash (not the password) is stored, and it verifies; `omit` is passed; both P2002 indexes → 409 with the right message; other errors are rethrown; the lookups are correct.
- `test/users.e2e-spec.ts` (3): **real** Postgres. The hash is stored but never returned. The same email in another case → 409. The DB enum rejects `'doctor'`. The rows are cleaned up afterwards.

## Try it yourself

```bash
docker compose exec postgres psql -U portal -d portal
\dT+ "Role"                 -- the enum type and its values
\d "User"                   -- columns, unique indexes, foreign key
```

In `node` (from `apps/api`):

```js
const a = await import('argon2');
const h = await a.hash('hello'); h
await a.verify(h, 'hello'); await a.verify(h, 'Hello');
console.time('hash'); await a.hash('hello'); console.timeEnd('hash');   // how slow?
```

## Gotchas

- **Never log a request body that has a password in it.** Keep that in mind when we add request logging.
- **`meta.target` is not there with driver adapters.** Read `meta.driverAdapterError.cause.constraint.index`, and test against the real DB.
- **`Omit<>` alone hides nothing at runtime.** Types are erased (Lesson 17); use Prisma `omit` or `select`.
- **Hashing is slow on purpose.** If a test suite hashes in a loop, it'll be slow too. Fake it, or hash once in `beforeAll`.
- **The npm `allowScripts` warning for `argon2` is harmless.** Its binaries are prebuilt. Don't approve scripts you don't need.
- **`npm audit` shows 5 warnings.** They are in dev tools (Prisma's CLI config, `@nestjs/cli`), not in argon2. Prisma is pinned on purpose (ADR-011), so they wait for a deliberate upgrade.

## Exercise

1. Change `timeCost` to `10` and time `hashPassword` (`console.time`). Then change it back. Why might a server pick a lower cost than a laptop?
2. Run `select "passwordHash" from "User";` after the e2e test creates a user (comment out the cleanup first). Point out the salt.
3. Write the "find then create" version of `UsersService.create` on paper, and describe two requests that both succeed.
4. Look up `needsRehash()` in the argon2 docs. Where would you call it to upgrade old hashes after raising the cost?
5. Why is `patientId` `@unique`? What bug would a missing `@unique` allow?

## Check yourself

1. What's the difference between hashing and encryption? Why is encryption wrong for passwords?
2. What does a salt protect against? Where is it stored?
3. Why is a *slow* hash good here, when slow is usually bad?
4. Name two reasons we picked argon2id over bcrypt.
5. Why does `create` catch P2002 instead of checking for an existing email first?
6. Where does Prisma 7 with a driver adapter put the name of the violated index?
7. Why is `passwordHash` left out with `omit`, and not just with `Omit<User, 'passwordHash'>`?
8. Why do we lowercase emails?
