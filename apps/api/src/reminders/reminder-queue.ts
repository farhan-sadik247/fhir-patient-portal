import type { DefaultJobOptions } from 'bullmq';

/** The queue between the cron job (adds) and ReminderProcessor (sends). */
export const REMINDERS_QUEUE = 'reminders';

/**
 * What a job carries: only ids and times, never names or medicines, because
 * Redis is not a place for health data. Dates are strings, because a job is
 * stored as JSON.
 */
export type ReminderJob =
  | { kind: 'dose'; reminderId: string }
  | {
      kind: 'appointment';
      appointmentId: string;
      start: string; // as it was when the job was made
      dueAt: string;
    };

export const REMINDER_JOB_OPTIONS: DefaultJobOptions = {
  // Try 3 times: at once, after 30 seconds, and 1 minute after that.
  attempts: 3,
  backoff: { type: 'exponential', delay: 30_000 },
  removeOnComplete: true, // the database remembers what was sent
  removeOnFail: { age: 7 * 24 * 60 * 60 }, // seconds; kept to look at
};

/**
 * A reminder later than this is never sent. After a long server failure, a
 * reminder for this morning could make someone take a double dose tonight.
 */
export const MAX_LATE_MS = 60 * 60_000;
