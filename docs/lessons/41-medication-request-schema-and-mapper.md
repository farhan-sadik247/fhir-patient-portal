# Lesson 41: MedicationRequest schema and mapper

**Date:** 2026-12-23
**Roadmap step:** MedicationRequest module (part 2: schema + mapper)
**Files:** [`medication-request.schema.ts`](../../apps/api/src/fhir/medication-request/medication-request.schema.ts) · [`medication-request.mapper.ts`](../../apps/api/src/fhir/medication-request/medication-request.mapper.ts) · [`datatypes.schema.ts`](../../apps/api/src/fhir/common/datatypes.schema.ts)
**Docs:** https://hl7.org/fhir/R4/medicationrequest.html · https://hl7.org/fhir/R4/datatypes.html#Timing · https://zod.dev/api#strict-objects

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Dosage** | FHIR's "how to take it": text, timing and amount. | (none) |
| **Timing** | FHIR's way to write a repeating schedule as data. | A cron expression, but readable |
| **`boundsPeriod`** | The first and last day of the schedule, both included. | (none) |
| **`intent`** | Why the record exists. `order` = a real prescription. | (none) |
| **`z.strictObject`** | An object schema that refuses unknown fields. | `forbidNonWhitelisted` in Nest's `ValidationPipe` |

## 2. The idea

A person reads `text`. A program reads `timing`. We store both.

"1 capsule twice a day for 7 days" becomes:

```json
{
  "text": "1 capsule twice a day for 7 days",
  "timing": {
    "repeat": {
      "frequency": 2, "period": 1, "periodUnit": "d",
      "timeOfDay": ["08:00:00", "20:00:00"],
      "boundsPeriod": { "start": "2026-12-23", "end": "2026-12-29" }
    }
  }
}
```

Read it as: `frequency` times every `period` days. So `frequency: 1, period: 2` is "once every second day".

## 3. Code walkthrough

### Three ways to treat unknown fields

| Zod | An unknown field is | We use it for |
|---|---|---|
| `z.object` | dropped silently | our own `/api` bodies |
| `z.looseObject` | kept | FHIR resources |
| `z.strictObject` | refused with a 400 | `timing.repeat` |

FHIR's `repeat` has more fields, such as `dayOfWeek`. Our reminders will not read them. If we kept `dayOfWeek: ["mon"]` but ignored it, the patient would be reminded every day. Refusing is safer than misunderstanding.

### Rules between fields

- `timeOfDay` has as many times as `frequency`, and none twice.
- `boundsPeriod.end` is not before `start`. The same day is fine: a one-day course.

`YYYY-MM-DD` strings sort in date order, so `p.end >= p.start` works without making dates.

### No timing at all

"When needed" has no schedule, so `timing` is optional. Such a prescription gets no reminders.

### Time zone

A FHIR `time` has no zone. `08:00:00` means 08:00 in Dhaka. We turn it into a real moment when we create reminders.

### The mapper

Same as Encounter, but simpler: `subject`, `requester` and `encounter` are single references, not lists.

`referenceTo()` moved to `fhir/common`, because two resources use it now.

## Revision box

> **`text` for people, `timing` for programs.**
> **`frequency` per `period` `periodUnit`:** 2 per 1 d = twice a day.
> **Loose** when extra data is harmless. **Strict** when ignoring it would be wrong.

## Gotchas

- `08:00` is not a FHIR time. The seconds are required: `08:00:00`.
- The schema doesn't check that `text` and `timing` say the same thing. No program can: the doctor's screen should write the text from the timing.
- An unknown field in a `strictObject` is reported on the object (`...timing.repeat`), not on the field.

## Exercise

1. On paper, write the `repeat` for "1 tablet at 09:00 every third day, from 1 to 31 January 2027".
2. Change `z.strictObject` to `z.looseObject`. Which test fails, and what would the patient notice?
3. From memory, write `toMedicationRequestData`. Why does it throw instead of returning a 400?

## Check yourself

1. Why do we store both `text` and `timing`?
2. What does `frequency: 3, period: 1, periodUnit: "d"` mean, and how many times must `timeOfDay` have?
3. Why is `repeat` strict when everything around it is loose?
4. Why can we compare the two dates as strings?
