import type { Job } from 'bullmq';
import type { AppointmentRemindersService } from './appointment-reminders.service.js';
import type { ReminderJob } from './reminder-queue.js';
import { ReminderCron } from './reminder.cron.js';
import { ReminderProcessor } from './reminder.processor.js';
import type { RemindersService } from './reminders.service.js';

const doses = { queueDue: vi.fn(), send: vi.fn() };
const appointments = { queueDue: vi.fn(), send: vi.fn() };
const services = [
  doses as unknown as RemindersService,
  appointments as unknown as AppointmentRemindersService,
] as const;

beforeEach(() => {
  vi.resetAllMocks();
});

describe('ReminderProcessor', () => {
  const processor = new ReminderProcessor(...services);
  const process = (data: ReminderJob) =>
    processor.process({ data } as Job<ReminderJob>);

  it('gives a dose job to RemindersService', async () => {
    await process({ kind: 'dose', reminderId: 'r1' });
    expect(doses.send).toHaveBeenCalledWith('r1');
    expect(appointments.send).not.toHaveBeenCalled();
  });

  it('gives an appointment job to AppointmentRemindersService', async () => {
    const data: ReminderJob = {
      kind: 'appointment',
      appointmentId: 'a1',
      start: '2026-12-24T04:00:00.000Z',
      dueAt: '2026-12-23T04:00:00.000Z',
    };
    await process(data);
    expect(appointments.send).toHaveBeenCalledWith(data);
    expect(doses.send).not.toHaveBeenCalled();
  });

  it('lets an error through, so BullMQ tries again', async () => {
    doses.send.mockRejectedValue(new Error('mail server down'));
    await expect(process({ kind: 'dose', reminderId: 'r1' })).rejects.toThrow(
      'mail server down',
    );
  });
});

it('ReminderCron queues what is due at the current time', async () => {
  const now = new Date('2026-12-23T02:05:00Z');
  vi.useFakeTimers({ now });
  try {
    const cron = new ReminderCron(...services);
    await cron.queueDoses();
    await cron.queueAppointments();
    expect(doses.queueDue).toHaveBeenCalledWith(now);
    expect(appointments.queueDue).toHaveBeenCalledWith(now);
  } finally {
    vi.useRealTimers();
  }
});
