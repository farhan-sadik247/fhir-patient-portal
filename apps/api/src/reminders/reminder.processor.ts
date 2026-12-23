import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { AppointmentRemindersService } from './appointment-reminders.service.js';
import { REMINDERS_QUEUE, type ReminderJob } from './reminder-queue.js';
import { RemindersService } from './reminders.service.js';

/**
 * Takes the jobs out of the queue, one at a time. If process() throws, BullMQ
 * tries the job again (see REMINDER_JOB_OPTIONS).
 * autorun: in tests it doesn't start by itself; they call the services.
 * https://docs.nestjs.com/techniques/queues#consumers
 */
@Processor(REMINDERS_QUEUE, { autorun: process.env.NODE_ENV !== 'test' })
export class ReminderProcessor extends WorkerHost {
  private readonly logger = new Logger(ReminderProcessor.name);

  constructor(
    private readonly remindersService: RemindersService,
    private readonly appointmentReminders: AppointmentRemindersService,
  ) {
    super();
  }

  async process(job: Job<ReminderJob>): Promise<void> {
    const { data } = job;
    switch (data.kind) {
      case 'dose':
        await this.remindersService.send(data.reminderId);
        break;
      case 'appointment':
        await this.appointmentReminders.send(data);
        break;
    }
  }

  /** After every failed attempt. Without this, a failure would be silent. */
  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    this.logger.error(
      `Job ${job?.id} failed, attempt ${job?.attemptsMade}: ${error.message}`,
    );
  }
}
