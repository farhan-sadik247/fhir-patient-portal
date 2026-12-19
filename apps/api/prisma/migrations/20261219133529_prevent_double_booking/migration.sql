-- Hand-written: Prisma's schema language can't describe these two rules.

-- An appointment must end after it starts.
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_end_after_start"
  CHECK ("end" > "start");

-- Lets a GiST index compare plain values (our uuid) with "=".
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- No two booked appointments of one practitioner may overlap.
-- Postgres refuses a row if, for some existing row, EVERY comparison is true:
--   same practitioner (=) AND overlapping time (&&).
-- tsrange(a, b) includes the start but not the end, so 10:00-10:20 and
-- 10:20-10:40 don't overlap. WHERE: cancelled appointments don't block a slot.
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_no_double_booking"
  EXCLUDE USING gist (
    "practitionerId" WITH =,
    tsrange("start", "end") WITH &&
  ) WHERE ("status" = 'booked');
