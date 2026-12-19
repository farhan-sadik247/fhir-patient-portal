# Lesson 27: Appointment schema and mapper

**Date:** 2026-12-19
**Roadmap step:** Appointment module (part 2: schema + mapper)
**Files:** [`appointment.schema.ts`](../../apps/api/src/fhir/appointment/appointment.schema.ts) · [`appointment.mapper.ts`](../../apps/api/src/fhir/appointment/appointment.mapper.ts) · [`datatypes.schema.ts`](../../apps/api/src/fhir/common/datatypes.schema.ts) (`fhirInstant`)
**Docs:** https://zod.dev/api#refinements · https://hl7.org/fhir/R4/datatypes.html#instant · https://docs.nestjs.com/pipes#schema-based-validation

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Instant** | FHIR's type for an exact moment: date, time with seconds, **and a time zone**. | `Date`, but as text |
| **UTC offset** | How far a local time is from UTC. Dhaka is `+06:00`. | (none) |
| **Cross-field rule** | A check that needs two fields, such as "end after start". | A validator on an Angular `FormGroup` instead of on one `FormControl` |

## 2. Which check goes where?

| Question | Where | Why |
|---|---|---|
| Is the body well-formed? | Zod schema | Needs only the body |
| May this user do it? Is it in the past? | Service (Lesson 28) | Needs the user or the clock |
| Is the slot free? Does the patient exist? | Database (Lesson 28) | Only the database knows for sure |

The schema is the first filter, before the controller runs.

## 3. Code walkthrough

### A time needs a zone

`2035-03-05T10:00:00` is a different moment in Dhaka and in London. `fhirInstant` refuses it and asks for `Z` (UTC) or an offset like `+06:00`.

The mapper then does `new Date(start)`. A `Date` is a moment, so `10:00+06:00` is stored as `04:00` UTC.

### End after start

```ts
.refine((a) => !(new Date(a.end) <= new Date(a.start)), {
  error: 'must be after start',
  path: ['end'],
})
```

- It sits on the **object**, because it needs two fields. `path` puts the message on `end`.
- It compares **dates, not text**. As text, `04:20+06:00` looks later than `04:00Z`, but it's almost 6 hours earlier.
- **Why `!(a <= b)` and not `a > b`?** Zod also runs this rule when a date is invalid. Every comparison with an Invalid Date is `false`. With `>`, a start of `"tomorrow"` gave two messages, one of them misleading. Our test caught it.

### Exactly one patient and one practitioner

The table has one `patientId` and one `practitionerId`, so the list must contain exactly one of each. The id must also be a UUID, otherwise Postgres throws an error and the client sees a 500.

Other participants, such as a room, are allowed and stay in the JSON.

### Mapper: list → columns

`toAppointmentData()` finds the two references with `parseReference()` (Lesson 8). If one is missing, it throws a plain `Error`, not a 400: the schema already checked, so it would be **our** bug.

## Gotchas

- **`z.iso.datetime()` allows missing seconds.** FHIR doesn't, so `fhirInstant` has one extra check.
- **`new Date('2035-02-30T04:00:00Z')` doesn't fail**, it can quietly become March 2. Let Zod check the date first.
- **The response keeps the client's text.** Send `10:00+06:00` and you get `10:00+06:00` back. Only the search column is UTC.

## Exercise

1. Send a booking in Swagger with `start` after `end`, then with no zone. Read both messages.
2. Change the rule to `new Date(a.end) > new Date(a.start)` and run `npm run test`. Which test fails, and why?
3. On paper: where would you put "an appointment is at most one hour"? Schema, service or database?

## Check yourself

1. Why does FHIR require a time zone in `start`?
2. Why is "end after start" on the object and not on `end`?
3. Why is `NaN > 5` false, and `NaN <= 5` too? How does the schema use that?
4. Why does the mapper throw a plain `Error` and not a `BadRequestException`?
