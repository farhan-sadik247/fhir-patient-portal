import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { MedicationRequest as FhirMedicationRequest } from '@medplum/fhirtypes';
import { Queue } from 'bullmq';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { upcomingDoses } from './dose-times.js';
import { Notifier } from './notifier.js';
import {
  MAX_LATE_MS,
  REMINDERS_QUEUE,
  type ReminderJob,
} from './reminder-queue.js';

/** The dose reminders of a prescription: create, put in the queue, send. */
@Injectable()
export class RemindersService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(REMINDERS_QUEUE) private readonly queue: Queue<ReminderJob>,
    private readonly notifier: Notifier,
  ) {}

  /**
   * Makes the reminders match the prescription. Call it with the `tx` that
   * saves the prescription, so the two can never disagree.
   */
  async replaceFor(
    medicationRequestId: string,
    request: FhirMedicationRequest,
    tx: Prisma.TransactionClient,
    now = new Date(),
  ): Promise<void> {
    await tx.doseReminder.deleteMany({
      where: {
        medicationRequestId,
        sentAt: null, // what was sent stays, as a record
        // Still active: keep one that is due but waits for the next cron run.
        // Ended: remove that one too.
        ...(request.status === 'active' && { dueAt: { gt: now } }),
      },
    });
    await tx.doseReminder.createMany({
      data: upcomingDoses(request, now).map((dueAt) => ({
        medicationRequestId,
        dueAt,
      })),
    });
  }

  /** Puts every reminder that is due and not sent in the queue. */
  async queueDue(now: Date): Promise<number> {
    const due = await this.prisma.doseReminder.findMany({
      where: {
        sentAt: null,
        dueAt: { gt: new Date(now.getTime() - MAX_LATE_MS), lte: now },
      },
      orderBy: { dueAt: 'asc' },
      select: { id: true },
    });
    if (due.length === 0) return 0;

    await this.queue.addBulk(
      due.map(({ id }) => ({
        name: 'dose',
        data: { kind: 'dose', reminderId: id },
        // BullMQ ignores a job whose id is already in the queue. So a
        // reminder that still waits is not added again 5 minutes later.
        opts: { jobId: `dose-${id}` },
      })),
    );
    return due.length;
  }

  /**
   * Sends one reminder. False if there is nothing to send any more: already
   * sent, too late, or removed because the prescription was changed.
   */
  async send(id: string, now = new Date()): Promise<boolean> {
    // Claim it first. If another run was faster, `sentAt` is no longer null
    // and nothing is updated: so nobody is reminded twice.
    const { count } = await this.prisma.doseReminder.updateMany({
      where: {
        id,
        sentAt: null,
        dueAt: { gt: new Date(now.getTime() - MAX_LATE_MS) },
      },
      data: { sentAt: now },
    });
    if (count === 0) return false;

    try {
      // Only the id: names and medicines don't belong in a log.
      await this.notifier.send(
        `Dose reminder ${id}: time to take your medicine`,
      );
    } catch (error) {
      // Give the claim back, so the next attempt can send it. Not if the
      // prescription was stopped in the meantime.
      await this.prisma.doseReminder.updateMany({
        where: { id, medicationRequest: { status: 'active' } },
        data: { sentAt: null },
      });
      throw error;
    }
    return true;
  }
}
