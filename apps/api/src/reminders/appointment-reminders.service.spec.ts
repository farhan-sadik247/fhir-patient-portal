import type { Queue } from 'bullmq';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AppointmentRemindersService } from './appointment-reminders.service.js';
import type { Notifier } from './notifier.js';

const ID = '9e8d7c6b-5a4f-4e3d-9c2b-1a0f9e8d7c6b';
const START = new Date('2026-12-24T04:00:00Z');
// 24 hours before the start, and 2 minutes.
const DUE_AT = new Date('2026-12-23T04:00:00Z');
const NOW = new Date('2026-12-23T04:02:00Z');

const job = {
  kind: 'appointment' as const,
  appointmentId: ID,
  start: START.toISOString(),
  dueAt: DUE_AT.toISOString(),
};

describe('AppointmentRemindersService', () => {
  const prisma = {
    appointment: { findMany: vi.fn(), findFirst: vi.fn() },
    appointmentReminder: { createMany: vi.fn(), deleteMany: vi.fn() },
  };
  const queue = { addBulk: vi.fn() };
  const notifier = { send: vi.fn() };
  const service = new AppointmentRemindersService(
    prisma as unknown as PrismaService,
    queue as unknown as Queue,
    notifier as unknown as Notifier,
  );

  beforeEach(() => {
    vi.resetAllMocks();
    prisma.appointment.findFirst.mockResolvedValue({ id: ID });
    prisma.appointmentReminder.createMany.mockResolvedValue({ count: 1 });
  });

  /** The first query is for 24 hours before, the second for 1 hour. */
  const starting24hLater = (reminders: { dueAt: Date }[]) =>
    prisma.appointment.findMany
      .mockResolvedValueOnce([{ id: ID, start: START, reminders }])
      .mockResolvedValueOnce([]);

  it('queueDue: looks 24 hours and 1 hour ahead, only at booked ones', async () => {
    starting24hLater([]);

    expect(await service.queueDue(NOW)).toBe(1);

    const wheres = prisma.appointment.findMany.mock.calls.map(
      ([query]) => (query as { where: object }).where,
    );
    expect(wheres).toEqual([
      {
        status: 'booked',
        start: {
          gt: new Date('2026-12-24T03:02:00Z'),
          lte: new Date('2026-12-24T04:02:00Z'),
        },
      },
      {
        status: 'booked',
        start: { gt: NOW, lte: new Date('2026-12-23T05:02:00Z') },
      },
    ]);
    expect(queue.addBulk).toHaveBeenCalledWith([
      {
        name: 'appointment',
        data: job,
        opts: { jobId: `appointment-${ID}-${DUE_AT.getTime()}` },
      },
    ]);
  });

  it('queueDue: skips one that was already sent', async () => {
    starting24hLater([{ dueAt: DUE_AT }]);
    expect(await service.queueDue(NOW)).toBe(0);
    expect(queue.addBulk).not.toHaveBeenCalled();
  });

  it('send: claims the reminder with a new row, then sends it', async () => {
    expect(await service.send(job, NOW)).toBe(true);

    expect(prisma.appointment.findFirst).toHaveBeenCalledWith({
      where: { id: ID, status: 'booked', start: START },
      select: { id: true },
    });
    expect(prisma.appointmentReminder.createMany).toHaveBeenCalledWith({
      data: [{ appointmentId: ID, dueAt: DUE_AT, sentAt: NOW }],
      skipDuplicates: true,
    });
    expect(notifier.send).toHaveBeenCalledOnce();
  });

  it('send: not when it was cancelled or moved', async () => {
    prisma.appointment.findFirst.mockResolvedValue(null);
    expect(await service.send(job, NOW)).toBe(false);
    expect(notifier.send).not.toHaveBeenCalled();
  });

  it('send: not when it was already sent', async () => {
    prisma.appointmentReminder.createMany.mockResolvedValue({ count: 0 });
    expect(await service.send(job, NOW)).toBe(false);
    expect(notifier.send).not.toHaveBeenCalled();
  });

  it('send: not when it is an hour late', async () => {
    const late = new Date('2026-12-23T05:00:00Z');
    expect(await service.send(job, late)).toBe(false);
    expect(notifier.send).not.toHaveBeenCalled();
  });

  it('send: gives the claim back when sending fails, and throws', async () => {
    notifier.send.mockRejectedValue(new Error('mail server down'));
    await expect(service.send(job, NOW)).rejects.toThrow('mail server down');
    expect(prisma.appointmentReminder.deleteMany).toHaveBeenCalledWith({
      where: { appointmentId: ID, dueAt: DUE_AT },
    });
  });
});
