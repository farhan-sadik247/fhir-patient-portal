import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { LAB_REPORT_QUEUE, type LabReportJob } from './lab-report-queue.js';
import { UploadsService } from './uploads.service.js';

/** Reads uploaded lab reports in the background (see ReminderProcessor). */
@Processor(LAB_REPORT_QUEUE, { autorun: process.env.NODE_ENV !== 'test' })
export class LabReportProcessor extends WorkerHost {
  private readonly logger = new Logger(LabReportProcessor.name);

  constructor(private readonly uploadsService: UploadsService) {
    super();
  }

  async process(job: Job<LabReportJob>): Promise<void> {
    await this.uploadsService.parse(job.data.uploadId);
  }

  /** After every failed attempt; after the last one, the patient must know. */
  @OnWorkerEvent('failed')
  async onFailed(
    job: Job<LabReportJob> | undefined,
    error: Error,
  ): Promise<void> {
    this.logger.error(
      `Job ${job?.id} failed, attempt ${job?.attemptsMade}: ${error.message}`,
    );
    // BullMQ sets finishedOn only when it won't try again.
    if (!job?.finishedOn) return;

    try {
      await this.uploadsService.markFailed(
        job.data.uploadId,
        'We could not read the report now. Please upload it again later.',
      );
    } catch (markError) {
      // Nobody waits for an event handler, so an error here must end here.
      this.logger.error(
        `Upload ${job.data.uploadId} stays open: ${String(markError)}`,
      );
    }
  }
}
