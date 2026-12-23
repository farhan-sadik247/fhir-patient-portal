import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { RemindersService } from './reminders.service.js';

/**
 * The clock of the reminders. It only says when; what happens is in
 * RemindersService, which can be tested without waiting five minutes.
 * https://docs.nestjs.com/techniques/task-scheduling
 */
@Injectable()
export class ReminderCron {
  constructor(private readonly remindersService: RemindersService) {}

  /** At :00, :05, :10 ... Off in tests: see ScheduleModule in AppModule. */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async sendDueReminders(): Promise<void> {
    await this.remindersService.sendDue(new Date());
  }
}
