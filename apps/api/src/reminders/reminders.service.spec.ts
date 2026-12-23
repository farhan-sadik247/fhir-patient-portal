import type { MedicationRequest as FhirMedicationRequest } from '@medplum/fhirtypes';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ReminderCron } from './reminder.cron.js';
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
  const service = new RemindersService(prisma as unknown as PrismaService);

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

  it('sends what was due in the last hour, and marks it as sent', async () => {
    prisma.doseReminder.findMany.mockResolvedValue([{ id: ID }]);
    prisma.doseReminder.updateMany.mockResolvedValue({ count: 1 });

    expect(await service.sendDue(NOW)).toBe(1);

    expect(prisma.doseReminder.findMany).toHaveBeenCalledWith({
      where: {
        sentAt: null,
        dueAt: { gt: new Date('2026-12-23T01:02:00Z'), lte: NOW },
      },
      orderBy: { dueAt: 'asc' },
      select: { id: true },
    });
    expect(prisma.doseReminder.updateMany).toHaveBeenCalledWith({
      where: { id: ID, sentAt: null },
      data: { sentAt: NOW },
    });
  });

  it('does not send one that another run has just claimed', async () => {
    prisma.doseReminder.findMany.mockResolvedValue([{ id: ID }]);
    prisma.doseReminder.updateMany.mockResolvedValue({ count: 0 });

    expect(await service.sendDue(NOW)).toBe(0);
  });
});

it('ReminderCron sends what is due at the current time', async () => {
  vi.useFakeTimers({ now: NOW });
  try {
    const sendDue = vi.fn();
    const cron = new ReminderCron({ sendDue } as unknown as RemindersService);
    await cron.sendDueReminders();
    expect(sendDue).toHaveBeenCalledWith(NOW);
  } finally {
    vi.useRealTimers();
  }
});
