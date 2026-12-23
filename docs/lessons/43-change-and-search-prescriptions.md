# Lesson 43: Changing and searching prescriptions

**Date:** 2026-12-23
**Roadmap step:** MedicationRequest module (part 4: update + search). **Module done.**
**Files:** [`medication-request.service.ts`](../../apps/api/src/fhir/medication-request/medication-request.service.ts) · [`medication-request-search.ts`](../../apps/api/src/fhir/medication-request/medication-request-search.ts) · [`medication-request-where.ts`](../../apps/api/src/fhir/medication-request/medication-request-where.ts)
**Docs:** https://hl7.org/fhir/R4/http.html#update · https://hl7.org/fhir/R4/valueset-medicationrequest-status.html · https://hl7.org/fhir/R4/search.html

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Status transition** | A move from one status to another. | An action in a reducer |
| **Terminal status** | One you can't come back from: `completed`, `stopped`, `cancelled`. | (none) |

## 2. The idea

```
           ┌→ completed  (the course is over)
active ────┼→ stopped    (ended early)
           └→ cancelled  (withdrawn)
```

There is no arrow back to `active`. To restart a medicine, the doctor writes a new prescription. The old one stays as history, and later no reminders come back to life by accident.

## 3. Code walkthrough

### 404 or 403?

| Doctor | Answer to PUT | Why |
|---|---|---|
| Wrote it | 200 | |
| Can only read it | **403** | They already know it exists, so say why |
| Can't see it | **404** | Don't reveal that it exists |

### The requester is checked twice

```ts
assertIsRequester(current.requesterId, user); // the stored one
assertIsRequester(data.requesterId, user);    // the one in the body
```

- Only the second check: a doctor could take over someone else's prescription by putting their own name in the body.
- Only the first: a doctor could sign their own with another doctor's name.

**The body is what the client claims. The database is what is true.** Check both.

### Rules for everyone

The patient can't change, and an ended prescription can't be active again. These bind admins too: they are about correct data, not about permission.

### Search

Same path as Lesson 36: parse → where → service → Bundle. Parameters: `_id`, `patient`, `requester`, `status`. Newest first, `id` breaks ties.

## Revision box

> **403** = you may know it, not change it. **404** = you may not know it.
> **On update, check the old row and the new body.**
> **Permission rules** depend on who you are. **Data rules** bind everyone.

## Gotchas

- `versionId` in the update's `where` stops two people from overwriting each other (409), as in Lesson 31.
- Moving between two ended statuses (`stopped` → `completed`) is allowed, to correct a mistake.

## Exercise

1. Remove `assertIsRequester(current...)`. Which test fails, and what is the attack?
2. In Swagger, stop a prescription, then try to make it `active`. Read the message.
3. On paper: should a patient be able to mark their own prescription `completed`? List what would have to change.

## Check yourself

1. Why does Dr. Tanvir get a 403 and Dr. Farzana a 404 for the same prescription?
2. Why check the requester in the row **and** in the body?
3. Why can't a stopped prescription be active again?
4. Which rules bind an admin too, and why?
