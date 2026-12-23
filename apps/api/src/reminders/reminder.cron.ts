import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AppointmentRemindersService } from './appointment-reminders.service.js';
import { RemindersService } from './reminders.service.js';

/**
 * The clock of the reminders. It only says when; what happens is in the
 * services, which can be tested without waiting five minutes. Two methods, so
 * an error in one doesn't stop the other.
 * https://docs.nestjs.com/techniques/task-scheduling
 */
@Injectable()
export class ReminderCron {
  constructor(
    private readonly remindersService: RemindersService,
    private readonly appointmentReminders: AppointmentRemindersService,
  ) {}

  /** At :00, :05, :10 ... Off in tests: see ScheduleModule in AppModule. */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async queueDoses(): Promise<void> {
    await this.remindersService.queueDue(new Date());
  }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async queueAppointments(): Promise<void> {
    await this.appointmentReminders.queueDue(new Date());
  }
}
