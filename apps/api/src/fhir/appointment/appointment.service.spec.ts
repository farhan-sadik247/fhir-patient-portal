import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Appointment as FhirAppointment } from '@medplum/fhirtypes';
import type { AuthUser } from '../../auth/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { parseAppointmentSearch } from './appointment-search.js';
import { toAppointmentData } from './appointment.mapper.js';
import { AppointmentService } from './appointment.service.js';

const ID = '9e8d7c6b-5a4f-4e3d-9c2b-1a0f9e8d7c6b';
const PATIENT_ID = '7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const DOCTOR_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';

const ADMIN: AuthUser = {
  userId: 'u1',
  role: 'admin',
  patientId: null,
  practitionerId: null,
};
const PATIENT: AuthUser = { ...ADMIN, role: 'patient', patientId: PATIENT_ID };
const DOCTOR: AuthUser = {
  ...ADMIN,
  role: 'practitioner',
  practitionerId: DOCTOR_ID,
};

const body: FhirAppointment = {
  resourceType: 'Appointment',
  status: 'booked',
  start: '2035-03-05T04:00:00Z',
  end: '2035-03-05T04:20:00Z',
  participant: [
    { actor: { reference: `Patient/${PATIENT_ID}` }, status: 'accepted' },
    { actor: { reference: `Practitioner/${DOCTOR_ID}` }, status: 'accepted' },
  ],
};
const row = {
  ...toAppointmentData(body),
  id: ID,
  versionId: 1,
  lastUpdated: new Date('2026-12-19T10:00:00Z'),
};

/** An error shaped like the ones Prisma 7 + adapter-pg really throws. */
function dbError(code: string, cause: object) {
  return new Prisma.PrismaClientKnownRequestError('database says no', {
    code,
    clientVersion: 'test',
    meta: { driverAdapterError: { cause } },
  });
}

describe('AppointmentService', () => {
  const prisma = {
    appointment: {
      create: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(),
  };
  const service = new AppointmentService(prisma as unknown as PrismaService);

  beforeEach(() => {
    vi.resetAllMocks();
    prisma.$transaction.mockImplementation((queries: Promise<unknown>[]) =>
      Promise.all(queries),
    );
  });

  describe('create', () => {
    it.each([
      ['a patient for themself', PATIENT],
      ['an admin for anyone', ADMIN],
    ])('%s: saved and returned', async (_label, user) => {
      prisma.appointment.create.mockResolvedValue(row);

      const result = await service.create(body, user);

      expect(prisma.appointment.create).toHaveBeenCalledWith({
        data: toAppointmentData(body),
      });
      expect(result).toMatchObject({ ...body, id: ID });
    });

    it.each<[string, AuthUser]>([
      ['another patient', { ...PATIENT, patientId: ID }],
      ['a patient with no linked record', { ...PATIENT, patientId: null }],
      ['the practitioner', DOCTOR],
    ])('403 for %s, without touching the database', async (_label, user) => {
      await expect(service.create(body, user)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.appointment.create).not.toHaveBeenCalled();
    });

    it.each<[string, Partial<FhirAppointment>]>([
      ['a status other than booked', { status: 'fulfilled' }],
      [
        'a start in the past',
        { start: '2020-01-01T04:00:00Z', end: '2020-01-01T04:20:00Z' },
      ],
    ])('400 for %s, also for an admin', async (_label, change) => {
      await expect(
        service.create({ ...body, ...change }, ADMIN),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.appointment.create).not.toHaveBeenCalled();
    });

    it('only an admin may book a time that is not a slot', async () => {
      prisma.appointment.create.mockResolvedValue(row);
      const wholeDay = { ...body, end: '2035-03-05T11:00:00Z' };

      await expect(service.create(wholeDay, PATIENT)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.appointment.create).not.toHaveBeenCalled();

      await service.create(wholeDay, ADMIN);
      expect(prisma.appointment.create).toHaveBeenCalledOnce();
    });

    it('409 when the exclusion constraint refuses the row', async () => {
      prisma.appointment.create.mockRejectedValue(
        dbError('P2039', { originalCode: '23P01' }),
      );
      await expect(service.create(body, PATIENT)).rejects.toThrow(
        ConflictException,
      );
    });

    it.each([
      ['Appointment_patientId_fkey', `Patient/${PATIENT_ID}`],
      ['Appointment_practitionerId_fkey', `Practitioner/${DOCTOR_ID}`],
    ])('400 naming the unknown person for %s', async (index, reference) => {
      prisma.appointment.create.mockRejectedValue(
        dbError('P2003', { originalCode: '23503', constraint: { index } }),
      );
      await expect(service.create(body, ADMIN)).rejects.toThrow(
        new BadRequestException(`participant: ${reference} does not exist`),
      );
    });

    it.each([
      ['a check constraint', dbError('P2039', { originalCode: '23514' })],
      ['a lost connection', new Error('connection lost')],
    ])('lets %s error through unchanged', async (_label, error) => {
      prisma.appointment.create.mockRejectedValue(error);
      await expect(service.create(body, ADMIN)).rejects.toBe(error);
    });
  });

  describe('findById', () => {
    it('looks only among the appointments the user may see', async () => {
      prisma.appointment.findFirst.mockResolvedValue(row);

      expect((await service.findById(ID, DOCTOR)).id).toBe(ID);
      expect(prisma.appointment.findFirst).toHaveBeenCalledWith({
        where: { AND: [{ practitionerId: DOCTOR_ID }, { id: ID }] },
      });
    });

    it('404 when there is no such row', async () => {
      prisma.appointment.findFirst.mockResolvedValue(null);
      await expect(service.findById(ID, PATIENT)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    const cancel: FhirAppointment = { ...body, status: 'cancelled' };
    const moved: FhirAppointment = {
      ...cancel,
      start: '2035-03-06T04:00:00Z',
      end: '2035-03-06T04:20:00Z',
    };

    beforeEach(() => {
      prisma.appointment.findFirst.mockResolvedValue(row);
      prisma.appointment.update.mockResolvedValue(row);
    });

    it('saves only if the version is still the one read', async () => {
      await service.update(ID, cancel, PATIENT);

      expect(prisma.appointment.findFirst).toHaveBeenCalledWith({
        where: { AND: [{ patientId: PATIENT_ID }, { id: ID }] },
      });
      expect(prisma.appointment.update).toHaveBeenCalledWith({
        where: { id: ID, versionId: 1 },
        data: { ...toAppointmentData(cancel), versionId: { increment: 1 } },
      });
    });

    it('404 when the user cannot see it', async () => {
      prisma.appointment.findFirst.mockResolvedValue(null);
      await expect(service.update(ID, cancel, PATIENT)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.appointment.update).not.toHaveBeenCalled();
    });

    it.each<[string, AuthUser, FhirAppointment]>([
      ['a patient moving it', PATIENT, moved],
      [
        'a patient adding a note',
        PATIENT,
        { ...cancel, description: 'changed' },
      ],
      [
        'a patient marking it fulfilled',
        PATIENT,
        { ...body, status: 'fulfilled' },
      ],
      ['a practitioner moving it', DOCTOR, moved],
    ])('403 for %s', async (_label, user, change) => {
      await expect(service.update(ID, change, user)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.appointment.update).not.toHaveBeenCalled();
    });

    it.each([
      ['already cancelled', { status: 'cancelled' }],
      ['already started', { start: new Date('2020-01-01T04:00:00Z') }],
    ])('400 when a patient cancels one %s', async (_label, stored) => {
      prisma.appointment.findFirst.mockResolvedValue({ ...row, ...stored });
      await expect(service.update(ID, cancel, PATIENT)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.appointment.update).not.toHaveBeenCalled();
    });

    it.each<[string, AuthUser, FhirAppointment]>([
      [
        'a practitioner changes the status',
        DOCTOR,
        { ...body, status: 'noshow' },
      ],
      ['an admin moves it', ADMIN, moved],
    ])('%s', async (_label, user, change) => {
      await service.update(ID, change, user);
      expect(prisma.appointment.update).toHaveBeenCalled();
    });

    it.each([
      ['someone else changed it first', dbError('P2025', {})],
      ['the new time is taken', dbError('P2039', { originalCode: '23P01' })],
    ])('409 when %s', async (_label, error) => {
      prisma.appointment.update.mockRejectedValue(error);
      await expect(service.update(ID, moved, ADMIN)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('fulfil', () => {
    const fulfil = () =>
      service.fulfil(ID, prisma as unknown as Prisma.TransactionClient);

    it('changes the column and the JSON, only for the version it read', async () => {
      prisma.appointment.findUniqueOrThrow.mockResolvedValue(row);
      prisma.appointment.updateMany.mockResolvedValue({ count: 1 });
      await fulfil();
      expect(prisma.appointment.updateMany).toHaveBeenCalledWith({
        where: { id: ID, versionId: 1 },
        data: {
          status: 'fulfilled',
          resource: { ...body, status: 'fulfilled' },
          versionId: { increment: 1 },
        },
      });
    });

    it('does nothing when it is already fulfilled', async () => {
      prisma.appointment.findUniqueOrThrow.mockResolvedValue({
        ...row,
        status: 'fulfilled',
      });
      await fulfil();
      expect(prisma.appointment.updateMany).not.toHaveBeenCalled();
    });

    it.each(['cancelled', 'noshow'])('409 when it is %s', async (status) => {
      prisma.appointment.findUniqueOrThrow.mockResolvedValue({
        ...row,
        status,
      });
      await expect(fulfil()).rejects.toThrow(ConflictException);
      expect(prisma.appointment.updateMany).not.toHaveBeenCalled();
    });

    it('409 when someone else changed it at the same moment', async () => {
      prisma.appointment.findUniqueOrThrow.mockResolvedValue(row);
      prisma.appointment.updateMany.mockResolvedValue({ count: 0 });
      await expect(fulfil()).rejects.toThrow(ConflictException);
    });
  });

  it('search counts and fetches with the same, limited where', async () => {
    prisma.appointment.count.mockResolvedValue(7);
    prisma.appointment.findMany.mockResolvedValue([row]);

    const result = await service.search(
      parseAppointmentSearch({ status: 'booked', _count: '5', _offset: '5' }),
      PATIENT,
    );

    const where = {
      AND: [{ patientId: PATIENT_ID }, { status: { in: ['booked'] } }],
    };
    expect(prisma.appointment.count).toHaveBeenCalledWith({ where });
    expect(prisma.appointment.findMany).toHaveBeenCalledWith({
      where,
      orderBy: [{ start: 'asc' }, { id: 'asc' }],
      skip: 5,
      take: 5,
    });
    expect(result.total).toBe(7);
    expect(result.appointments.map((a) => a.id)).toEqual([ID]);
  });
});
