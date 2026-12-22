import { NotFoundException } from '@nestjs/common';
import type { PractitionerService } from '../fhir/practitioner/practitioner.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import {
  type TimeRange,
  freeSlots,
  isSlot,
  overlaps,
  slotsOfDay,
  slotsQuerySchema,
} from './slots.js';
import { SlotsService } from './slots.service.js';

/** `range('04:00', '04:20')`: a UTC time range on 5 March 2035. */
const range = (start: string, end: string): TimeRange => ({
  start: new Date(`2035-03-05T${start}:00Z`),
  end: new Date(`2035-03-05T${end}:00Z`),
});
const LONG_AGO = new Date('2020-01-01T00:00:00Z');

describe('slotsOfDay', () => {
  it('gives 24 slots from 09:00 to 17:00 in Dhaka (03:00 to 11:00 UTC)', () => {
    const slots = slotsOfDay('2035-03-05');

    expect(slots).toHaveLength(24);
    expect(slots[0]).toEqual(range('03:00', '03:20'));
    expect(slots[23]).toEqual(range('10:40', '11:00'));
  });
});

describe('isSlot', () => {
  it('accepts every slot the endpoint offers', () => {
    expect(slotsOfDay('2035-03-05').every(isSlot)).toBe(true);
  });

  it.each([
    ['between two slots', range('04:10', '04:30')],
    ['two slots long', range('04:00', '04:40')],
    ['too short', range('04:00', '04:10')],
    ['the whole day', range('03:00', '11:00')],
    ['before opening', range('02:40', '03:00')],
    ['after closing', range('11:00', '11:20')],
    ['at night: already the next day in Dhaka', range('21:00', '21:20')],
  ])('refuses %s', (_label, time) => {
    expect(isSlot(time)).toBe(false);
  });
});

describe('overlaps', () => {
  const slot = range('04:00', '04:20');

  it.each([
    ['the same time', range('04:00', '04:20'), true],
    ['ends inside', range('03:50', '04:10'), true],
    ['starts inside', range('04:10', '04:30'), true],
    ['around it', range('03:00', '05:00'), true],
    ['inside it', range('04:05', '04:10'), true],
    ['ends as it starts', range('03:40', '04:00'), false],
    ['starts as it ends', range('04:20', '04:40'), false],
  ])('%s → %s', (_label, other, expected) => {
    expect(overlaps(slot, other)).toBe(expected);
    expect(overlaps(other, slot)).toBe(expected);
  });
});

describe('freeSlots', () => {
  const slots = slotsOfDay('2035-03-05');

  it('leaves out every slot a booking touches', () => {
    // 04:10-04:30 covers parts of two slots.
    const free = freeSlots(slots, [range('04:10', '04:30')], LONG_AGO);

    expect(free).toHaveLength(22);
    expect(free).not.toContainEqual(range('04:00', '04:20'));
    expect(free).not.toContainEqual(range('04:20', '04:40'));
  });

  it('leaves out slots that have started', () => {
    const now = new Date('2035-03-05T10:20:00Z');
    expect(freeSlots(slots, [], now)).toEqual([range('10:40', '11:00')]);
  });
});

describe('slotsQuerySchema', () => {
  it.each([undefined, '', '2035', '2035-03', '2035-02-30', '05-03-2035'])(
    'refuses date %s',
    (date) => {
      expect(slotsQuerySchema.safeParse({ date }).success).toBe(false);
    },
  );

  it('accepts a real day', () => {
    expect(slotsQuerySchema.safeParse({ date: '2035-03-05' }).success).toBe(
      true,
    );
  });
});

describe('SlotsService', () => {
  const prisma = { appointment: { findMany: vi.fn() } };
  const practitioners = { findById: vi.fn() };
  const service = new SlotsService(
    prisma as unknown as PrismaService,
    practitioners as unknown as PractitionerService,
  );

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('asks only for booked appointments that overlap the working day', async () => {
    prisma.appointment.findMany.mockResolvedValue([range('03:00', '03:20')]);

    const free = await service.findFree('doctor-1', '2035-03-05');

    expect(prisma.appointment.findMany).toHaveBeenCalledWith({
      where: {
        practitionerId: 'doctor-1',
        status: 'booked',
        start: { lt: new Date('2035-03-05T11:00:00Z') },
        end: { gt: new Date('2035-03-05T03:00:00Z') },
      },
      select: { start: true, end: true },
    });
    expect(free).toHaveLength(23);
  });

  it('404 for an unknown practitioner', async () => {
    practitioners.findById.mockRejectedValue(new NotFoundException());
    await expect(service.findFree('nobody', '2035-03-05')).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.appointment.findMany).not.toHaveBeenCalled();
  });
});
