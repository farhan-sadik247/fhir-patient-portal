import { Injectable, Logger } from '@nestjs/common';

/**
 * Sends one message. A line in the log for now; email or push can replace it
 * here without changing the reminders. If sending fails, it must throw: the
 * queue then tries again.
 */
@Injectable()
export class Notifier {
  private readonly logger = new Logger(Notifier.name);

  async send(message: string): Promise<void> {
    this.logger.log(message);
  }
}
