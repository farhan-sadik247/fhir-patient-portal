# Lesson 38: Patients book slots only

**Date:** 2026-12-22
**Roadmap step:** Limit patient bookings to the times from the slots endpoint
**Files:** [`slots.ts`](../../apps/api/src/slots/slots.ts) (`isSlot`) · [`appointment.service.ts`](../../apps/api/src/fhir/appointment/appointment.service.ts) · [`slots.spec.ts`](../../apps/api/src/slots/slots.spec.ts)
**Docs:** https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat · https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html

---

## 1. New terms

| Term | Meaning | Angular / Next.js equivalent |
|---|---|---|
| **Single source of truth** | One place holds a rule, and everything else asks it. | One shared constant or store, not a copy per component |
| **Server-side enforcement** | The API refuses bad input, whatever the screen allowed. | Validating in the route handler, not only in the form |
| **`Intl.DateTimeFormat`** | JavaScript's built-in date formatter that knows time zones. | Angular's `DatePipe` with a time zone |

## 2. The idea

The slots endpoint (Lesson 30) **suggested** times, but `POST /fhir/Appointment` accepted any. A patient could book 3 a.m., or a doctor's whole day, by calling the API directly.

| Who | May book |
|---|---|
| Patient | exactly one slot: 20 minutes, 09:00–17:00 in Dhaka |
| Admin | any future time |

## 3. Code walkthrough

### `isSlot`

```ts
return slotsOfDay(dhakaDay.format(start)).some((slot) => /* same start and end */);
```

It doesn't repeat "20 minutes" or "09:00". It builds the same list the endpoint offers and looks for an exact match. Change `SLOT_MINUTES` to 30, and both follow.

`dhakaDay.format(start)` answers "which day is this in Dhaka?". 21:00 UTC on 5 March is already 03:00 on 6 March there.

Dates are compared with `getTime()`. `===` on two `Date` objects compares the objects, not the moments, so it's always false.

### Where it's enforced

In `AppointmentService.create()`, not in the Zod schema: the rule depends on **who** is asking, and the schema only sees the body.

It's written as "not an admin", so a role added later gets the strict rule by default.

### 400 or 409?

| Situation | Status |
|---|---|
| Not a slot at all | 400: asking again won't help |
| A real slot, but taken | 409: another slot will work |

The database constraint (Lesson 28) still decides whether a slot is taken.

## Revision box

> **Suggesting is not enforcing.** The server checks again.
> **One rule, one place** → build the list once, compare with it.
> **Compare dates** with `getTime()`.

## Gotchas

- `10:00+06:00` and `04:00Z` are the same moment, so both are accepted.
- Changing the opening hours doesn't touch existing appointments. They can still be read and cancelled.
- Doctors all share the same hours for now.

## Exercise

1. In Swagger, as Rahim, take a slot from the slots endpoint and book it. Then change `end` to 40 minutes later and try again.
2. Set `SLOT_MINUTES` to 30. Which tests fail, and which still pass? Set it back.
3. On paper: how would you give each doctor their own hours? Which function would need a new parameter?

## Check yourself

1. Why isn't it enough that the booking screen only shows free slots?
2. Why does `isSlot` build the list instead of checking the minutes itself?
3. Why is this rule in the service and not in the schema?
4. When is it a 400 and when a 409?
