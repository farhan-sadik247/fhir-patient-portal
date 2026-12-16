# Lesson 11: Prisma model and your first migration

**Date:** 2026-12-16
**Roadmap step:** Patient Prisma model + migration
**Files:** [`prisma/schema.prisma`](../../apps/api/prisma/schema.prisma) · [`prisma/migrations/20261216074615_add_patient/migration.sql`](../../apps/api/prisma/migrations/20261216074615_add_patient/migration.sql) · [`migration_lock.toml`](../../apps/api/prisma/migrations/migration_lock.toml) · [DATA_MODEL.md](../DATA_MODEL.md)
**Docs:** https://www.prisma.io/docs/orm/prisma-migrate/getting-started · https://www.prisma.io/docs/orm/prisma-client/special-fields-and-types/working-with-json-fields · https://www.postgresql.org/docs/17/datatype-json.html · ADR-002 in [DECISIONS.md](../DECISIONS.md)

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Model** | A table described in `schema.prisma`. `model Patient { ... }` → table `"Patient"`. | (none; like an interface, but it creates a table) |
| **Migration** | A versioned SQL file that changes the schema (create table, add column). Committed to git, replayed in order on every machine. | Git history, but for the database |
| **`prisma migrate dev`** | Dev command: compares `schema.prisma` with the DB, **writes** a new migration, **applies** it. | (none) |
| **`prisma migrate deploy`** | Production/CI command: **only applies** existing migrations. Never writes new ones. Used in Phase 7. | (none) |
| **`_prisma_migrations`** | A table Prisma creates to remember which migrations ran. | (none) |
| **Shadow database** | A temporary DB `migrate dev` creates to check the migrations replay cleanly, then drops. Needs permission to create databases (our Docker user has it). | (none) |
| **JSONB** | Postgres's binary JSON type. Stores any JSON, can be queried and indexed. Prisma's `Json` = `jsonb`. | (none) |
| **Search column** | A normal column holding a value copied out of the JSON (`family`, `birthDate`) so searching is plain SQL. | A denormalised field |
| **Native type (`@db.X`)** | Tells Prisma the exact Postgres type: `@db.Uuid` → `uuid`, `@db.Date` → `date`. | (none) |
| **Index** | A lookup structure that makes some queries fast (like a book index). Costs space and slows writes a little. | (none) |

## 2. The workflow

```
edit schema.prisma
      │
      ▼
npx prisma migrate dev --name add_patient
      │   1. compares schema.prisma with the real database
      │   2. writes prisma/migrations/20261216074615_add_patient/migration.sql
      │   3. runs that SQL on the database
      │   4. records it in the _prisma_migrations table
      ▼
npx prisma generate        ← Prisma 7: migrate dev no longer does this for you
      │   rebuilds src/generated/prisma, so TypeScript knows prisma.patient
      ▼
commit schema.prisma + the migrations folder
```

**Why commit the SQL and not just the schema?** The schema says what the database should look like *now*. The migrations say *how to get there* from empty, step by step. A teammate, CI, or the production server runs `migrate deploy` and gets exactly the same tables, in the same order. Never edit a migration that's already been committed and applied somewhere; make a new one.

## 3. The model

```prisma
model Patient {
  id          String   @id @default(uuid()) @db.Uuid
  versionId   Int      @default(1)
  lastUpdated DateTime @updatedAt
  resource    Json

  family    String?
  given     String?
  birthDate DateTime? @db.Date
  gender    String?
  active    Boolean   @default(true)

  @@index([birthDate])
}
```

| Field | Why it's like this |
|---|---|
| `id ... @db.Uuid` | A real Postgres `uuid` (16 bytes) instead of `text` (36+). Postgres also **rejects** a malformed id. That's why we'll add `ParseUUIDPipe` on `:id`: `GET /fhir/Patient/xyz` should be a clean 400, not a database error. |
| `@default(uuid())` | Prisma generates the UUID **in the app**, not in the database (see the SQL below). |
| `versionId Int @default(1)` | `meta.versionId`. A number so the service can `+ 1` on update; `buildMeta()` turns it into a string. |
| `lastUpdated @updatedAt` | `meta.lastUpdated`. Prisma sets it on create **and** on every update. |
| `resource Json` | The full FHIR JSON (the source of truth for responses). **Without** `id` and `meta`: those come from the columns above, so they can never disagree. |
| `family` / `given` | **All** names, space-separated (`"Rahim Uddin"`), so searching "Uddin" finds a middle name too. |
| `birthDate @db.Date` | Date only, no time or time zone. FHIR `birthDate` is a date. |
| `?` | Nullable: FHIR allows a Patient without these. Our "required on create" rule is checked in the DTO, not the database. |

### The ADR-002 idea: JSON + copied-out columns

```
 resource (jsonb)                                     search columns
 ┌───────────────────────────────────────────┐        ┌──────────┬─────────────┬────────────┐
 │ { "resourceType": "Patient",              │  copy  │ family   │ given       │ birthDate  │
 │   "name": [{ "family": "Hossain",         │ ─────► │ Hossain  │ Rahim Uddin │ 1990-05-20 │
 │              "given": ["Rahim","Uddin"] }],│        └──────────┴─────────────┴────────────┘
 │   "birthDate": "1990-05-20", ... }        │
 └───────────────────────────────────────────┘
   returned to clients as-is (+ id, meta)          used in WHERE clauses
```

You *could* search inside JSONB directly (`resource->'name'->0->>'family'`), but it's awkward in Prisma and hard to index. Copy-out columns keep search simple. The cost: the mapper (next step) **must** update both together, every time.

## 4. Reading the generated SQL

[`migration.sql`](../../apps/api/prisma/migrations/20261216074615_add_patient/migration.sql):

```sql
CREATE TABLE "Patient" (
    "id" UUID NOT NULL,
    "versionId" INTEGER NOT NULL DEFAULT 1,
    "lastUpdated" TIMESTAMP(3) NOT NULL,
    "resource" JSONB NOT NULL,
    "family" TEXT,
    "given" TEXT,
    "birthDate" DATE,
    "gender" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "Patient_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Patient_birthDate_idx" ON "Patient"("birthDate");
```

Things to notice:
- **`id` and `lastUpdated` have no `DEFAULT`.** Prisma Client fills them in. If you insert a row by hand in `psql`, you must give both.
- **Quoted names** (`"Patient"`, `"versionId"`): Postgres lowercases unquoted names, so in `psql` you must write `select * from "Patient"`. (Some teams use `@@map("patients")` to get snake_case tables; we kept Prisma's defaults to keep the schema short.)
- **`TIMESTAMP(3)` without time zone**: millisecond precision. Prisma always writes UTC into it.
- `Patient_pkey` and `Patient_birthDate_idx`: names generated by Prisma.

[`migration_lock.toml`](../../apps/api/prisma/migrations/migration_lock.toml) just records `provider = "postgresql"`. Commit it too.

## 5. Indexes: why only `birthDate`

A normal (btree) index is a sorted list. It helps with `=`, `<`, `>`, `BETWEEN` and "starts with". FHIR `birthdate=ge1990-01-01` is a range, so the `birthDate` index helps.

Our name search will be **case-insensitive "contains"**: SQL `ILIKE '%hoss%'`. With a `%` at the start there's no sorted position to jump to, so a btree index **can't be used**. DATA_MODEL had `@@index([family])` and `@@index([given])`. We dropped them: they'd slow down every write and never help a read. If name search ever gets slow (thousands of patients), the fix is a **trigram index** (`pg_trgm` extension, GIN index), which does support `ILIKE '%x%'`.

## 6. What we verified

| Check | Result |
|---|---|
| `npx prisma validate` / `format` | ✅ |
| `npx prisma migrate dev --name add_patient` | created + applied `20261216074615_add_patient` |
| `npx prisma migrate status` | "Database schema is up to date!" |
| `psql \d "Patient"` | columns, `uuid`, `jsonb`, `date`, both indexes ✅ |
| `_prisma_migrations` | 1 row, applied |
| Round trip (throwaway script, deleted) | create → Prisma made the UUID, `versionId` 1, `lastUpdated` set; `given contains "midd"` (insensitive) found it; JSON came back intact; row deleted, table empty |
| `tsc`, lint, `format:check`, unit 64/64, e2e 7/7, build | ✅ (no app code uses the table yet) |

> **Revision: JSONB doesn't keep key order.** We stored `{ "resourceType": "Patient", "name": ..., ... }` and got back `{ "name": ..., ..., "resourceType": "Patient" }`. JSONB stores keys in its own order (and removes duplicate keys). For FHIR this doesn't matter: JSON objects are unordered. If you ever need the exact original text, Postgres has the plain `json` type, but it's slower to query.

> **Revision: dates and UTC.** `@db.Date` comes back as a JS `Date` at midnight UTC (`1990-05-20T00:00:00.000Z`). When the mapper turns it back into FHIR, use the `YYYY-MM-DD` part of the UTC string (`toISOString().slice(0, 10)`), not `toLocaleDateString()`, which depends on the server's time zone.

## Gotchas

- **Prisma 7: run `npx prisma generate` after `migrate dev`.** Otherwise TypeScript doesn't know about `prisma.patient` yet.
- **Don't edit an applied migration.** Change `schema.prisma` and create a new migration.
- **`migrate dev` may offer to reset the database** if your history and the DB disagree. Reset = all data deleted. Fine locally with seed data, never in production.
- **`migrate dev` is for your machine; `migrate deploy` is for CI/production.**
- **Postgres must be running** (`docker compose up -d`) for any `migrate` command.
- **Quoted table names in `psql`:** `select * from "Patient";`, not `select * from patient;`.

## Exercise

1. **Look at it yourself.** `npx prisma studio` (opens in the browser) and find the empty `Patient` table. Or: `docker compose exec postgres psql -U portal -d portal -c '\d "Patient"'`.
2. **Insert by hand.** In `psql`, try `insert into "Patient" (resource) values ('{}');`. Read the error. Which columns are missing a default, and why?
3. **A second migration (then undo it).** Add `telecom String?` to the model, run `npx prisma migrate dev --name add_patient_telecom`, read the new SQL. Then undo: delete that migration folder, remove the field, and run `npx prisma migrate reset` (deletes all local data; that's fine, the table is empty). Check `migrate status` again.
4. **Bad UUID.** In `psql`: `select * from "Patient" where id = 'xyz';`. What error do you get? Which future piece of our API will stop this from ever reaching the database?

## Check yourself

1. What's a migration, and why do we commit the SQL files and not just `schema.prisma`?
2. What does `migrate dev` do, step by step? How is `migrate deploy` different?
3. Why do we store the full FHIR JSON *and* copy some fields into columns? What's the cost?
4. Why aren't `id` and `meta` stored inside the `resource` JSON?
5. Why `@db.Uuid` instead of a plain `String`?
6. Why does `given` hold all given names instead of only the first?
7. Why is there an index on `birthDate` but not on `family`?
8. Why did the JSON come back with its keys in a different order, and does it matter?
