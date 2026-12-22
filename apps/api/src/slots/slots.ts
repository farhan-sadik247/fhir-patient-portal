import { z } from 'zod';
import { parsePartialDate } from '../fhir/common/search-params.js';

/** Working hours, the same for every practitioner and every day for now. */
export const TIME_ZONE = 'Asia/Dhaka';
const OPENS = '09:00';
const CLOSES = '17:00';
const SLOT_MINUTES = 20;
// Bangladesh has no summer time, so a fixed offset is enough. A country with
// summer time would need a time zone library here.
const UTC_OFFSET = '+06:00';

/** The query of GET /api/practitioners/:id/slots. */
export const slotsQuerySchema = z.object({
  date: z
    .string({ error: 'is required, as YYYY-MM-DD' })
    .refine((value) => value.length === 10 && !!parsePartialDate(value), {
      error: 'must be a real date as YYYY-MM-DD',
    }),
});

export interface TimeRange {
  start: Date;
  end: Date;
}

/** All slots of one day in Dhaka, free or not: 09:00-09:20 ... 16:40-17:00. */
export function slotsOfDay(date: string): TimeRange[] {
  const closes = new Date(`${date}T${CLOSES}:00${UTC_OFFSET}`).getTime();
  const step = SLOT_MINUTES * 60_000;

  const slots: TimeRange[] = [];
  let start = new Date(`${date}T${OPENS}:00${UTC_OFFSET}`).getTime();
  while (start + step <= closes) {
    slots.push({ start: new Date(start), end: new Date(start + step) });
    start += step;
  }
  return slots;
}

// 'en-CA' writes dates as YYYY-MM-DD.
const dhakaDay = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE });

/** Which day it is in Dhaka at this moment, as YYYY-MM-DD. */
export function dayInDhaka(moment: Date): string {
  return dhakaDay.format(moment);
}

/**
 * True if this is exactly one of our slots, free or not. Compares with the
 * list the slots endpoint offers, so the two can't disagree.
 */
export function isSlot({ start, end }: TimeRange): boolean {
  return slotsOfDay(dayInDhaka(start)).some(
    (slot) =>
      slot.start.getTime() === start.getTime() &&
      slot.end.getTime() === end.getTime(),
  );
}

/**
 * Same rule as the database constraint: touching is not overlapping, so
 * 10:00-10:20 and 10:20-10:40 fit next to each other.
 */
export function overlaps(a: TimeRange, b: TimeRange): boolean {
  return a.start < b.end && b.start < a.end;
}

/** The slots that start after `now` and don't overlap a booked time. */
export function freeSlots(
  slots: TimeRange[],
  booked: TimeRange[],
  now: Date,
): TimeRange[] {
  return slots.filter(
    (slot) => slot.start > now && !booked.some((busy) => overlaps(slot, busy)),
  );
}
