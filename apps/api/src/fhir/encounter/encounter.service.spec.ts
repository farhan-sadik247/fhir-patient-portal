import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Encounter as FhirEncounter } from '@medplum/fhirtypes';
import type { AuthUser } from '../../auth/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { toEncounterData } from './encounter.mapper.js';
import { EncounterService } from './encounter.service.js';

const ID = '3a2b1c0d-9e8f-4a7b-8c6d-5e4f3a2b1c0d';
const PATIENT_ID = '7b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const DOCTOR_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const APPOINTMENT_ID = '9e8d7c6b-5a4f-4e3d-9c2b-1a0f9e8d7c6b';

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

const walkIn: FhirEncounter = {
  resourceType: 'Encounter',
  status: 'in-progress',
  class: { code: 'AMB' },
  subject: { reference: `Patient/${PATIENT_ID}` },
  participant: [{ individual: { reference: `Practitioner/${DOCTOR_ID}` } }],
  period: { start: '2026-12-20T04:00:00Z' },
};
const linked: FhirEncounter = {
  ...walkIn,
  appointment: [{ reference: `Appointment/${APPOINTMENT_ID}` }],
};
const row = {
  ...toEncounterData(linked),
  id: ID,
  versionId: 1,
  lastUpdated: new Date('2026-12-20T04:00:00Z'),
};

/** An error shaped like the ones Prisma 7 + adapter-pg really throws. */
function dbError(code: string, index: string) {
  return new Prisma.PrismaClientKnownRequestError('database says no', {
    code,
    clientVersion: 'test',
    meta: { driverAdapterError: { cause: { constraint: { index } } } },
  });
}

describe('EncounterService', () => {
  const prisma = {
    encounter: { create: vi.fn(), findFirst: vi.fn() },
    appointment: { findFirst: vi.fn() },
  };
  const service = new EncounterService(prisma as unknown as PrismaService);

  beforeEach(() => {
    vi.resetAllMocks();
    prisma.encounter.create.mockResolvedValue(row);
    prisma.appointment.findFirst.mockResolvedValue({ id: APPOINTMENT_ID });
  });

  it.each([
    ['the practitioner', DOCTOR],
    ['an admin', ADMIN],
  ])('create: %s records a visit', async (_label, user) => {
    expect(await service.create(linked, user)).toMatchObject({ id: ID });
    expect(prisma.appointment.findFirst).toHaveBeenCalledWith({
      where: {
        id: APPOINTMENT_ID,
        patientId: PATIENT_ID,
        practitionerId: DOCTOR_ID,
      },
      select: { id: true },
    });
    expect(prisma.encounter.create).toHaveBeenCalledWith({
      data: toEncounterData(linked),
    });
  });

  it('create: a walk-in needs no appointment check', async () => {
    await service.create(walkIn, DOCTOR);
    expect(prisma.appointment.findFirst).not.toHaveBeenCalled();
    expect(prisma.encounter.create).toHaveBeenCalled();
  });

  it.each<[string, AuthUser]>([
    ['another practitioner', { ...DOCTOR, practitionerId: ID }],
    ['a practitioner with no link', { ...DOCTOR, practitionerId: null }],
    ['the patient', PATIENT],
  ])('create: 403 for %s, without any query', async (_label, user) => {
    await expect(service.create(linked, user)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.appointment.findFirst).not.toHaveBeenCalled();
    expect(prisma.encounter.create).not.toHaveBeenCalled();
  });

  it('create: 400 when the appointment does not fit', async () => {
    prisma.appointment.findFirst.mockResolvedValue(null);
    await expect(service.create(linked, ADMIN)).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.encounter.create).not.toHaveBeenCalled();
  });

  it('create: 409 when the appointment already has an encounter', async () => {
    prisma.encounter.create.mockRejectedValue(
      dbError('P2002', 'Encounter_appointmentId_key'),
    );
    await expect(service.create(linked, DOCTOR)).rejects.toThrow(
      ConflictException,
    );
  });

  it.each([
    ['Encounter_patientId_fkey', `subject: Patient/${PATIENT_ID}`],
    ['Encounter_practitionerId_fkey', `participant: Practitioner/${DOCTOR_ID}`],
  ])('create: 400 naming the unknown person for %s', async (index, who) => {
    prisma.encounter.create.mockRejectedValue(dbError('P2003', index));
    await expect(service.create(walkIn, ADMIN)).rejects.toThrow(
      new BadRequestException(`${who} does not exist`),
    );
  });

  it('create: lets an unexpected error through unchanged', async () => {
    const error = new Error('connection lost');
    prisma.encounter.create.mockRejectedValue(error);
    await expect(service.create(walkIn, ADMIN)).rejects.toBe(error);
  });

  it('findById looks only among the encounters the user may see', async () => {
    prisma.encounter.findFirst.mockResolvedValue(row);
    expect((await service.findById(ID, PATIENT)).id).toBe(ID);
    expect(prisma.encounter.findFirst).toHaveBeenCalledWith({
      where: { AND: [{ patientId: PATIENT_ID }, { id: ID }] },
    });
  });

  it('findById: 404 when there is no such row', async () => {
    prisma.encounter.findFirst.mockResolvedValue(null);
    await expect(service.findById(ID, DOCTOR)).rejects.toThrow(
      NotFoundException,
    );
  });
});
