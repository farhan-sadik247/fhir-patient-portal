import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service.js';
import { Notifier } from './notifier.js';
import {
  MAX_LATE_MS,
  REMINDERS_QUEUE,
  type ReminderJob,
} from './reminder-queue.js';

type AppointmentJob = Extract<ReminderJob, { kind: 'appointment' }>;

const HOUR_MS = 60 * 60_000;
/** How long before the start a patient is reminded. */
const LEAD_TIMES_MS = [24 * HOUR_MS, HOUR_MS];

/**
 * Appointment reminders, 24 hours and 1 hour before the start. Nothing is
 * stored when an appointment is booked: the cron job looks at what starts
 * soon, so a cancelled or moved appointment needs no extra work.
 */
@Injectable()
export class AppointmentRemindersService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(REMINDERS_QUEUE) private readonly queue: Queue<ReminderJob>,
    private readonly notifier: Notifier,
  ) {}

  /** Puts every reminder that is due and not sent in the queue. */
  async queueDue(now: Date): Promise<number> {
    const jobs: AppointmentJob[] = [];
    for (const lead of LEAD_TIMES_MS) {
      const latestStart = now.getTime() + lead;
      const rows = await this.prisma.appointment.findMany({
        where: {
          status: 'booked',
          start: {
            gt: new Date(latestStart - MAX_LATE_MS),
            lte: new Date(latestStart),
          },
        },
        select: { id: true, start: true, reminders: true },
      });
      for (const { id, start, reminders } of rows) {
        const dueAt = start.getTime() - lead;
        if (reminders.some((sent) => sent.dueAt.getTime() === dueAt)) continue;
        jobs.push({
          kind: 'appointment',
          appointmentId: id,
          start: start.toISOString(),
          dueAt: new Date(dueAt).toISOString(),
        });
      }
    }
    if (jobs.length === 0) return 0;

    await this.queue.addBulk(
      jobs.map((data) => ({
        name: 'appointment',
        data,
        // A job id may not contain ":", so the time is a number here.
        opts: {
          jobId: `appointment-${data.appointmentId}-${Date.parse(data.dueAt)}`,
        },
      })),
    );
    return jobs.length;
  }

  /**
   * Sends one reminder. False if there is nothing to send any more: already
   * sent, too late, or the appointment was cancelled or moved.
   */
  async send(job: AppointmentJob, now = new Date()): Promise<boolean> {
    const { appointmentId } = job;
    const dueAt = new Date(job.dueAt);
    if (dueAt.getTime() <= now.getTime() - MAX_LATE_MS) return false;

    // The job may have waited. Is the appointment still what it was?
    const appointment = await this.prisma.appointment.findFirst({
      where: {
        id: appointmentId,
        status: 'booked',
        start: new Date(job.start),
      },
      select: { id: true },
    });
    if (!appointment) return false;

    // Claim it first, as with the doses. Here the claim is a new row: if it
    // exists already, skipDuplicates adds nothing and the count is 0.
    const { count } = await this.prisma.appointmentReminder.createMany({
      data: [{ appointmentId, dueAt, sentAt: now }],
      skipDuplicates: true,
    });
    if (count === 0) return false;

    try {
      await this.notifier.send(
        `Appointment reminder ${appointmentId}: your appointment is coming up`,
      );
    } catch (error) {
      // Give the claim back, so the next attempt can send it.
      await this.prisma.appointmentReminder.deleteMany({
        where: { appointmentId, dueAt },
      });
      throw error;
    }
    return true;
  }
}
