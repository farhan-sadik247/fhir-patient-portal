const TIME_ZONE = 'Asia/Dhaka';

const longDay = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeZone: TIME_ZONE,
});
const dayWithName = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: TIME_ZONE,
});
const time = new Intl.DateTimeFormat('en-GB', {
  timeStyle: 'short',
  timeZone: TIME_ZONE,
});
// 'en-CA' writes dates as YYYY-MM-DD.
const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE });

/** '2026-12-17T18:00:00Z' → '18 Dec 2026': the day in Dhaka. */
export function formatDay(moment: string): string {
  return longDay.format(new Date(moment));
}

/** '2027-01-20T04:00:00Z' → 'Wednesday 20 January 2027' */
export function formatDayWithName(moment: string): string {
  return dayWithName.format(new Date(moment));
}

/** '2027-01-20T04:00:00Z' → '10:00' */
export function formatTime(moment: string): string {
  return time.format(new Date(moment));
}

/** '2026-12-17T18:00:00Z' → '2026-12-18': the day in Dhaka. */
export function dayOf(moment: string): string {
  return isoDay.format(new Date(moment));
}

/** Today in Dhaka as YYYY-MM-DD, for date inputs. */
export function today(): string {
  return isoDay.format(new Date());
}

/** ('1990-05-20', '2026-12-24') → 36. Compares text: '12-24' >= '05-20'. */
export function ageOn(birthDate: string, day: string): number {
  const years = Number(day.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return day.slice(5) < birthDate.slice(5) ? years - 1 : years;
}

/** ('2026-12-31', 1) → '2027-01-01'. Counts in UTC: every day has 24 hours. */
export function addDays(day: string, days: number): string {
  const moment = new Date(`${day}T00:00:00Z`);
  moment.setUTCDate(moment.getUTCDate() + days);
  return moment.toISOString().slice(0, 10);
}

/** True for a real day as YYYY-MM-DD: not 2026-02-30. */
export function isDay(text: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(text) &&
    !Number.isNaN(Date.parse(`${text}T00:00:00Z`)) &&
    // JavaScript may turn Feb 30 into March 2, so compare.
    addDays(text, 0) === text
  );
}
