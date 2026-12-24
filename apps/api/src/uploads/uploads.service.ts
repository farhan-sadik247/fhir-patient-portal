import { randomUUID } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Observation as FhirObservation } from '@medplum/fhirtypes';
import { Queue } from 'bullmq';
import type { AuthUser } from '../auth/auth-user.js';
import { isRecordNotFound } from '../fhir/common/prisma-errors.js';
import {
  toFhirObservation,
  toObservationData,
} from '../fhir/observation/observation.mapper.js';
import type {
  Observation as ObservationRow,
  UploadJob as UploadRow,
  UploadStatus,
} from '../generated/prisma/client.js';
import {
  InsightsClient,
  InsightsRefusedError,
} from '../insights/insights.client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { completeDrafts } from './complete-drafts.js';
import { FileStorage } from './file-storage.js';
import { LAB_REPORT_QUEUE, type LabReportJob } from './lab-report-queue.js';

/** An upload as the API returns it. Not FHIR, except the results in it. */
export interface UploadResponse {
  id: string;
  status: UploadStatus;
  /** Why it failed, for the patient to read. */
  error: string | null;
  sampleDate: string;
  createdAt: Date;
  /** Lines of the report that look like a result but could not be read. */
  unmatched: string[];
  observations: FhirObservation[];
}

/** One line in the list of uploads. */
export type UploadSummary = Pick<
  UploadResponse,
  'id' | 'status' | 'sampleDate' | 'createdAt'
>;

/** The list shows only the newest ones. */
const LIST_LIMIT = 50;

/** Still being worked on. Anything else is an end result. */
const OPEN: UploadStatus[] = ['pending', 'processing'];

/** Lab reports uploaded by patients: store, read in the background, show. */
@Injectable()
export class UploadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly insights: InsightsClient,
    @InjectQueue(LAB_REPORT_QUEUE) private readonly queue: Queue<LabReportJob>,
  ) {}

  /** Stores the file and puts it in the queue. Doesn't wait for the results. */
  async create(
    pdf: Buffer,
    sampleDate: string,
    user: AuthUser,
  ): Promise<UploadResponse> {
    const patientId = ownPatientId(user);
    const id = randomUUID();
    const fileName = `${id}.pdf`;

    await this.storage.save(fileName, pdf);
    try {
      const row = await this.prisma.uploadJob.create({
        data: { id, patientId, fileName, sampleDate: new Date(sampleDate) },
      });
      // After the row exists: a fast worker would not find it otherwise.
      await this.queue.add(
        'parse',
        { uploadId: id },
        { jobId: `upload-${id}` },
      );
      return toResponse({ ...row, observations: [] });
    } catch (error) {
      // Files and Redis are not part of a database transaction, so we clean
      // up by hand. The file first: it must go even if the database is down.
      await this.storage.remove(fileName);
      await this.prisma.uploadJob.deleteMany({ where: { id } });
      throw error;
    }
  }

  /** Your own uploads, newest first, without the results. */
  async findAllOwn(user: AuthUser): Promise<UploadSummary[]> {
    const rows = await this.prisma.uploadJob.findMany({
      where: { patientId: ownPatientId(user) },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: LIST_LIMIT,
      select: { id: true, status: true, sampleDate: true, createdAt: true },
    });
    return rows.map((row) => ({ ...row, sampleDate: toDay(row.sampleDate) }));
  }

  /** Someone else's upload gives the same 404 as an unknown id. */
  async findOwn(id: string, user: AuthUser): Promise<UploadResponse> {
    const row = await this.prisma.uploadJob.findFirst({
      where: { id, patientId: ownPatientId(user) },
      include: {
        observations: { orderBy: [{ effectiveDate: 'desc' }, { id: 'asc' }] },
      },
    });
    if (!row) {
      throw new NotFoundException(`Upload ${id} not found`);
    }
    return toResponse(row);
  }

  /**
   * The patient has checked the results: the correct ones become `final`, the
   * others `cancelled`. All of it in one transaction, and only once.
   * 404 not yours, 409 not waiting for a check, 400 an id of something else.
   */
  async confirm(
    id: string,
    correctIds: string[],
    user: AuthUser,
  ): Promise<UploadResponse> {
    const { status } = await this.findOwn(id, user);

    try {
      await this.prisma.$transaction(async (tx) => {
        // The claim: of two requests at once, only one finds "needs_review".
        const { count } = await tx.uploadJob.updateMany({
          where: { id, status: 'needs_review' },
          data: { status: 'confirmed' },
        });
        if (count === 0) {
          throw new ConflictException(
            `This upload can't be confirmed (status: ${status})`,
          );
        }

        const results = await tx.observation.findMany({
          where: { uploadJobId: id },
        });
        const unknown = correctIds.find(
          (wanted) => !results.some((row) => row.id === wanted),
        );
        if (unknown) {
          // Throwing also undoes the claim above.
          throw new BadRequestException(
            `observationIds: ${unknown} is not a result of this upload`,
          );
        }

        for (const row of results) {
          // An admin may already have corrected or cancelled one.
          if (row.status !== 'preliminary') continue;

          const isCorrect = correctIds.includes(row.id);
          // Through the mapper, so the JSON and the column stay the same.
          const data = toObservationData({
            ...toFhirObservation(row),
            status: isCorrect ? 'final' : 'cancelled',
          });
          await tx.observation.update({
            where: { id: row.id, versionId: row.versionId },
            data: { ...data, versionId: { increment: 1 } },
          });
        }
      });
    } catch (error) {
      if (isRecordNotFound(error)) {
        throw new ConflictException(
          'A result was changed by someone else. Read the upload again.',
        );
      }
      throw error;
    }
    return this.findOwn(id, user);
  }

  /**
   * The background work: file → FastAPI → rows. If it throws, the job is
   * tried again. If FastAPI refuses the file, that is an answer: we save it
   * and return.
   */
  async parse(id: string): Promise<void> {
    const upload = await this.prisma.uploadJob.findUnique({ where: { id } });
    if (!upload || !OPEN.includes(upload.status)) {
      return; // removed, or already done by an earlier attempt
    }
    await this.prisma.uploadJob.update({
      where: { id },
      data: { status: 'processing' },
    });

    const pdf = await this.storage.read(upload.fileName);
    try {
      const report = await this.insights.parseLabReport(pdf, upload.patientId);
      if (report.observations.length === 0) {
        await this.markFailed(
          id,
          'We found no results that we can read in this report',
          report.unmatched,
        );
        return;
      }
      const observations = completeDrafts(
        report.observations,
        upload.patientId,
        toDay(upload.sampleDate),
      ).map((draft) => ({ ...toObservationData(draft), uploadJobId: id }));

      // Both or neither: the results, and the status that says they are there.
      await this.prisma.$transaction(async (tx) => {
        // The claim (Lesson 52). If the job runs twice at the same time, only
        // one of them finds "processing", so results are never saved twice.
        const { count } = await tx.uploadJob.updateMany({
          where: { id, status: 'processing' },
          data: { status: 'needs_review', unmatched: report.unmatched },
        });
        if (count === 1) {
          await tx.observation.createMany({ data: observations });
        }
      });
    } catch (error) {
      if (!(error instanceof InsightsRefusedError)) {
        throw error;
      }
      await this.markFailed(id, error.message);
    }
  }

  /** Ends an upload that is still open. A finished one is left alone. */
  async markFailed(
    id: string,
    message: string,
    unmatched: string[] = [],
  ): Promise<void> {
    await this.prisma.uploadJob.updateMany({
      where: { id, status: { in: OPEN } },
      data: { status: 'failed', error: message, unmatched },
    });
  }
}

/** Only accounts with a Patient have uploads. */
function ownPatientId(user: AuthUser): string {
  if (!user.patientId) {
    throw new ForbiddenException('Your account is not linked to a patient');
  }
  return user.patientId;
}

/** A `date` column comes back as midnight in UTC. */
function toDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Leaves out fileName and patientId: the patient doesn't need them. */
function toResponse(
  row: UploadRow & { observations: ObservationRow[] },
): UploadResponse {
  return {
    id: row.id,
    status: row.status,
    error: row.error,
    sampleDate: toDay(row.sampleDate),
    createdAt: row.createdAt,
    unmatched: row.unmatched,
    observations: row.observations.map(toFhirObservation),
  };
}
