import type { MedicationRequest as FhirMedicationRequest } from '@medplum/fhirtypes';
import type { Queue } from 'bullmq';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { Notifier } from './notifier.js';
import { RemindersService } from './reminders.service.js';

const ID = '1f2e3d4c-5b6a-4978-8a9b-0c1d2e3f4a5b';
// 08:02 in Dhaka: the 08:00 dose is due, the next cron run is at 08:05.
const NOW = new Date('2026-12-23T02:02:00Z');

const active: FhirMedicationRequest = {
  resourceType: 'MedicationRequest',
  status: 'active',
  intent: 'order',
  medicationCodeableConcept: { text: 'Metformin 500 mg tablet' },
  subject: { reference: 'Patient/1' },
  dosageInstruction: [
    {
      text: '1 tablet twice a day for 1 day',
      timing: {
        repeat: {
          frequency: 2,
          period: 1,
          periodUnit: 'd',
          timeOfDay: ['08:00:00', '20:00:00'],
          boundsPeriod: { start: '2026-12-23', end: '2026-12-23' },
        },
      },
    },
  ],
};

describe('RemindersService', () => {
  const prisma = {
    doseReminder: {
      deleteMany: vi.fn(),
      createMany: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
  };
  const tx = prisma as unknown as Prisma.TransactionClient;
  const queue = { addBulk: vi.fn() };
  const notifier = { send: vi.fn() };
  const service = new RemindersService(
    prisma as unknown as PrismaService,
    queue as unknown as Queue,
    notifier as unknown as Notifier,
  );

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('active: replaces the coming ones, keeps one that is due right now', async () => {
    await service.replaceFor(ID, active, tx, NOW);

    expect(prisma.doseReminder.deleteMany).toHaveBeenCalledWith({
      where: { medicationRequestId: ID, sentAt: null, dueAt: { gt: NOW } },
    });
    expect(prisma.doseReminder.createMany).toHaveBeenCalledWith({
      data: [
        { medicationRequestId: ID, dueAt: new Date('2026-12-23T14:00:00Z') },
      ],
    });
  });

  it('stopped: removes every one that was not sent, adds none', async () => {
    await service.replaceFor(ID, { ...active, status: 'stopped' }, tx, NOW);

    expect(prisma.doseReminder.deleteMany).toHaveBeenCalledWith({
      where: { medicationRequestId: ID, sentAt: null },
    });
    expect(prisma.doseReminder.createMany).toHaveBeenCalledWith({ data: [] });
  });

  it('queueDue: one job per reminder that was due in the last hour', async () => {
    prisma.doseReminder.findMany.mockResolvedValue([{ id: ID }]);

    expect(await service.queueDue(NOW)).toBe(1);

    expect(prisma.doseReminder.findMany).toHaveBeenCalledWith({
      where: {
        sentAt: null,
        dueAt: { gt: new Date('2026-12-23T01:02:00Z'), lte: NOW },
      },
      orderBy: { dueAt: 'asc' },
      select: { id: true },
    });
    expect(queue.addBulk).toHaveBeenCalledWith([
      {
        name: 'dose',
        data: { kind: 'dose', reminderId: ID },
        opts: { jobId: `dose-${ID}` },
      },
    ]);
  });

  it('queueDue: nothing due, nothing added', async () => {
    prisma.doseReminder.findMany.mockResolvedValue([]);
    expect(await service.queueDue(NOW)).toBe(0);
    expect(queue.addBulk).not.toHaveBeenCalled();
  });

  it('send: claims the reminder, then sends it', async () => {
    prisma.doseReminder.updateMany.mockResolvedValue({ count: 1 });

    expect(await service.send(ID, NOW)).toBe(true);

    expect(prisma.doseReminder.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: {
        id: ID,
        sentAt: null,
        dueAt: { gt: new Date('2026-12-23T01:02:00Z') },
      },
      data: { sentAt: NOW },
    });
    expect(notifier.send).toHaveBeenCalledOnce();
  });

  it('send: nothing to claim (sent, too late or removed), nothing sent', async () => {
    prisma.doseReminder.updateMany.mockResolvedValue({ count: 0 });
    expect(await service.send(ID, NOW)).toBe(false);
    expect(notifier.send).not.toHaveBeenCalled();
  });

  it('send: gives the claim back when sending fails, and throws', async () => {
    prisma.doseReminder.updateMany.mockResolvedValue({ count: 1 });
    notifier.send.mockRejectedValue(new Error('mail server down'));

    await expect(service.send(ID, NOW)).rejects.toThrow('mail server down');

    expect(prisma.doseReminder.updateMany).toHaveBeenLastCalledWith({
      where: { id: ID, medicationRequest: { status: 'active' } },
      data: { sentAt: null },
    });
  });
});
