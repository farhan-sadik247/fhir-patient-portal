/**
 * Days and times in Dhaka. The database and FHIR work in UTC; working hours
 * and medicine times are meant in local time. All conversions are here.
 */
export const TIME_ZONE = 'Asia/Dhaka';
// Bangladesh has no summer time, so a fixed offset is enough. A country with
// summer time would need a time zone library here.
const UTC_OFFSET = '+06:00';

export const DAY_MS = 24 * 60 * 60_000;

/** The moment it is this time in Dhaka: `('2026-12-23', '08:00:00')`. */
export function dhakaMoment(day: string, time: string): Date {
  return new Date(`${day}T${time}${UTC_OFFSET}`);
}

// 'en-CA' writes dates as YYYY-MM-DD.
const dhakaDay = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE });

/** Which day it is in Dhaka at this moment, as YYYY-MM-DD. */
export function dayInDhaka(moment: Date): string {
  return dhakaDay.format(moment);
}

/**
 * `('2026-12-31', 1)` → `'2027-01-01'`. Only the calendar matters here, so it
 * counts in UTC, where every day has exactly 24 hours.
 */
export function addDays(day: string, days: number): string {
  const moment = new Date(`${day}T00:00:00Z`).getTime() + days * DAY_MS;
  return new Date(moment).toISOString().slice(0, 10);
}
