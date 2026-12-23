import { Module } from '@nestjs/common';
import { ReminderCron } from './reminder.cron.js';
import { RemindersService } from './reminders.service.js';

/**
 * Dose reminders. No controller: they are created with a prescription and
 * sent by a cron job.
 */
@Module({
  providers: [RemindersService, ReminderCron],
  exports: [RemindersService], // for MedicationRequestService
})
export class RemindersModule {}
