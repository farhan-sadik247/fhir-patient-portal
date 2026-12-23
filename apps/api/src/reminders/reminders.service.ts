import { Injectable, Logger } from '@nestjs/common';
import type { MedicationRequest as FhirMedicationRequest } from '@medplum/fhirtypes';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { upcomingDoses } from './dose-times.js';

/**
 * A reminder later than this is never sent. After a long server failure, a
 * reminder for this morning could make someone take a double dose tonight.
 */
const MAX_LATE_MS = 60 * 60_000;

/** Creates the dose reminders of a prescription, and sends the due ones. */
@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);

  constructor(private readonly prisma: PrismaService) {}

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

  /**
   * Sends every reminder that is due and not sent. Returns how many.
   * "Sending" is a line in the log for now.
   */
  async sendDue(now: Date): Promise<number> {
    const due = await this.prisma.doseReminder.findMany({
      where: {
        sentAt: null,
        dueAt: { gt: new Date(now.getTime() - MAX_LATE_MS), lte: now },
      },
      orderBy: { dueAt: 'asc' },
      select: { id: true },
    });

    let sent = 0;
    for (const { id } of due) {
      // Claim it first. If another run was faster, `sentAt` is no longer null
      // and nothing is updated: so nobody is reminded twice.
      const { count } = await this.prisma.doseReminder.updateMany({
        where: { id, sentAt: null },
        data: { sentAt: now },
      });
      if (count === 0) continue;
      // Only the id: names and medicines don't belong in a log.
      this.logger.log(`Dose reminder ${id}: time to take your medicine`);
      sent++;
    }
    return sent;
  }
}
