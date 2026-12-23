import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AppointmentRemindersService } from './appointment-reminders.service.js';
import { Notifier } from './notifier.js';
import { REMINDER_JOB_OPTIONS, REMINDERS_QUEUE } from './reminder-queue.js';
import { ReminderCron } from './reminder.cron.js';
import { ReminderProcessor } from './reminder.processor.js';
import { RemindersService } from './reminders.service.js';

/**
 * Dose and appointment reminders. No controller: a cron job puts what is due
 * in a queue, and a processor sends it.
 */
@Module({
  imports: [
    // Makes the queue injectable with @InjectQueue(REMINDERS_QUEUE).
    BullModule.registerQueue({
      name: REMINDERS_QUEUE,
      defaultJobOptions: REMINDER_JOB_OPTIONS,
    }),
  ],
  providers: [
    RemindersService,
    AppointmentRemindersService,
    Notifier,
    ReminderCron,
    ReminderProcessor,
  ],
  exports: [RemindersService], // for MedicationRequestService
})
export class RemindersModule {}
