import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { AuthUser } from '../auth/auth-user.js';
import {
  type InsightsClient,
  InsightsRefusedError,
} from '../insights/insights.client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { FileStorage } from './file-storage.js';
import type { LabReportJob } from './lab-report-queue.js';
import { UploadsService } from './uploads.service.js';

const PATIENT_ID = '3f2b8c1e-5d4a-4c7b-9e21-7a6f0d1c2b3a';
const UPLOAD_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const PDF = Buffer.from('%PDF-1.7');

const patient: AuthUser = {
  userId: 'u1',
  role: 'patient',
  patientId: PATIENT_ID,
  practitionerId: null,
};

const row = {
  id: UPLOAD_ID,
  patientId: PATIENT_ID,
  status: 'pending',
  fileName: `${UPLOAD_ID}.pdf`,
  sampleDate: new Date('2026-12-18T00:00:00Z'),
  error: null,
  unmatched: [],
  createdAt: new Date('2026-12-24T06:00:00Z'),
  updatedAt: new Date('2026-12-24T06:00:00Z'),
};

const draft = {
  resourceType: 'Observation',
  category: [
    {
      coding: [
        {
          system: 'http://terminology.hl7.org/CodeSystem/observation-category',
          code: 'laboratory',
        },
      ],
    },
  ],
  code: { coding: [{ system: 'http://loinc.org', code: '718-7' }] },
  valueQuantity: { value: 12.4, unit: 'g/dL' },
};

describe('UploadsService', () => {
  const prisma = {
    uploadJob: {
      create: vi.fn(),
      deleteMany: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    observation: { createMany: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    $transaction: vi.fn(),
  };
  const storage = { save: vi.fn(), read: vi.fn(), remove: vi.fn() };
  const insights = { parseLabReport: vi.fn() };
  const queue = { add: vi.fn() };
  const service = new UploadsService(
    prisma as unknown as PrismaService,
    storage as unknown as FileStorage,
    insights as unknown as InsightsClient,
    queue as unknown as Queue<LabReportJob>,
  );

  beforeEach(() => {
    vi.resetAllMocks();
    prisma.uploadJob.create.mockResolvedValue(row);
    prisma.uploadJob.findFirst.mockResolvedValue({ ...row, observations: [] });
    prisma.uploadJob.findUnique.mockResolvedValue(row);
    prisma.uploadJob.updateMany.mockResolvedValue({ count: 1 });
    prisma.$transaction.mockImplementation(
      (work: (tx: typeof prisma) => Promise<void>) => work(prisma),
    );
    storage.read.mockResolvedValue(PDF);
    insights.parseLabReport.mockResolvedValue({
      observations: [draft],
      unmatched: ['WBC 7.2'],
    });
  });

  describe('create', () => {
    it('stores the file under our own name and queues only the id', async () => {
      const result = await service.create(PDF, '2026-12-18', patient);

      const { id, fileName } = prisma.uploadJob.create.mock.calls[0][0]
        .data as { id: string; fileName: string };
      expect(fileName).toBe(`${id}.pdf`);
      expect(storage.save).toHaveBeenCalledWith(fileName, PDF);
      expect(queue.add).toHaveBeenCalledWith(
        'parse',
        { uploadId: id },
        { jobId: `upload-${id}` },
      );
      expect(result).toMatchObject({
        status: 'pending',
        sampleDate: '2026-12-18',
      });
      expect(result).not.toHaveProperty('fileName');
    });

    it('leaves nothing behind if the queue fails', async () => {
      queue.add.mockRejectedValue(new Error('redis down'));

      await expect(service.create(PDF, '2026-12-18', patient)).rejects.toThrow(
        'redis down',
      );
      expect(storage.remove).toHaveBeenCalledTimes(1);
      expect(prisma.uploadJob.deleteMany).toHaveBeenCalledTimes(1);
    });

    it('403 for an account without a patient, before storing', async () => {
      await expect(
        service.create(PDF, '2026-12-18', { ...patient, patientId: null }),
      ).rejects.toThrow(ForbiddenException);
      expect(storage.save).not.toHaveBeenCalled();
    });
  });

  it('findAllOwn: only your own, with the day as text', async () => {
    const { id, status, sampleDate, createdAt } = row;
    prisma.uploadJob.findMany.mockResolvedValue([
      { id, status, sampleDate, createdAt },
    ]);

    await expect(service.findAllOwn(patient)).resolves.toEqual([
      { id, status, sampleDate: '2026-12-18', createdAt },
    ]);
    expect(prisma.uploadJob.findMany.mock.calls[0][0].where).toEqual({
      patientId: PATIENT_ID,
    });
  });

  it('findOwn: searches only your own, otherwise 404', async () => {
    prisma.uploadJob.findFirst.mockResolvedValue(null);

    await expect(service.findOwn(UPLOAD_ID, patient)).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.uploadJob.findFirst.mock.calls[0]?.[0].where).toEqual({
      id: UPLOAD_ID,
      patientId: PATIENT_ID,
    });
  });

  describe('confirm', () => {
    const result = (id: string, status = 'preliminary') => ({
      id,
      status,
      versionId: 1,
      lastUpdated: new Date(),
      resource: {
        ...draft,
        status,
        subject: { reference: `Patient/${PATIENT_ID}` },
        effectiveDateTime: '2026-12-17T18:00:00.000Z',
      },
    });

    beforeEach(() => {
      prisma.observation.findMany.mockResolvedValue([
        result('o1'),
        result('o2'),
        result('o3', 'cancelled'),
      ]);
    });

    it('correct ones become final, the others cancelled', async () => {
      await service.confirm(UPLOAD_ID, ['o1', 'o3'], patient);

      const updates = prisma.observation.update.mock.calls.map(
        ([{ where, data }]) => [where.id, data.status, data.resource.status],
      );
      // o3 was already cancelled by an admin: not touched.
      expect(updates).toEqual([
        ['o1', 'final', 'final'],
        ['o2', 'cancelled', 'cancelled'],
      ]);
      expect(prisma.observation.update.mock.calls[0][0]).toMatchObject({
        where: { versionId: 1 },
        data: { versionId: { increment: 1 } },
      });
    });

    it('409 if it is not waiting for a check', async () => {
      prisma.uploadJob.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.confirm(UPLOAD_ID, [], patient)).rejects.toThrow(
        ConflictException,
      );
      expect(prisma.observation.update).not.toHaveBeenCalled();
    });

    it('400 for an id of something else', async () => {
      await expect(service.confirm(UPLOAD_ID, ['x'], patient)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.observation.update).not.toHaveBeenCalled();
    });

    it("404 for someone else's, before changing anything", async () => {
      prisma.uploadJob.findFirst.mockResolvedValue(null);
      await expect(service.confirm(UPLOAD_ID, [], patient)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('parse', () => {
    it('saves the results together with the status', async () => {
      await service.parse(UPLOAD_ID);

      expect(insights.parseLabReport).toHaveBeenCalledWith(PDF, PATIENT_ID);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.uploadJob.updateMany).toHaveBeenCalledWith({
        where: { id: UPLOAD_ID, status: 'processing' },
        data: { status: 'needs_review', unmatched: ['WBC 7.2'] },
      });
      const { data } = prisma.observation.createMany.mock.calls[0][0];
      expect(data).toHaveLength(1);
      expect(data[0]).toMatchObject({
        uploadJobId: UPLOAD_ID,
        patientId: PATIENT_ID,
        status: 'preliminary',
        code: '718-7',
      });
    });

    it('saves nothing if another run was faster', async () => {
      prisma.uploadJob.updateMany.mockResolvedValue({ count: 0 });
      await service.parse(UPLOAD_ID);
      expect(prisma.observation.createMany).not.toHaveBeenCalled();
    });

    it.each([null, { ...row, status: 'needs_review' }])(
      'does nothing if it is gone or done',
      async (found) => {
        prisma.uploadJob.findUnique.mockResolvedValue(found);
        await service.parse(UPLOAD_ID);
        expect(insights.parseLabReport).not.toHaveBeenCalled();
      },
    );

    it('refused: failed with the reason, and no new attempt', async () => {
      insights.parseLabReport.mockRejectedValue(
        new InsightsRefusedError('The PDF has no text.'),
      );

      await expect(service.parse(UPLOAD_ID)).resolves.toBeUndefined();
      expect(prisma.uploadJob.updateMany.mock.calls[0]?.[0].data).toEqual({
        status: 'failed',
        error: 'The PDF has no text.',
        unmatched: [],
      });
    });

    it('FastAPI down: throws, so BullMQ tries again', async () => {
      insights.parseLabReport.mockRejectedValue(new Error('not reachable'));

      await expect(service.parse(UPLOAD_ID)).rejects.toThrow('not reachable');
      expect(prisma.uploadJob.updateMany).not.toHaveBeenCalled();
    });

    it('no results: failed, but keeps the lines it could not read', async () => {
      insights.parseLabReport.mockResolvedValue({
        observations: [],
        unmatched: ['Hb 13.5'],
      });
      await service.parse(UPLOAD_ID);

      expect(prisma.uploadJob.updateMany.mock.calls[0]?.[0].data).toMatchObject(
        { status: 'failed', unmatched: ['Hb 13.5'] },
      );
      expect(prisma.observation.createMany).not.toHaveBeenCalled();
    });
  });
});
