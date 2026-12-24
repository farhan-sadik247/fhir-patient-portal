import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { InsightsModule } from '../insights/insights.module.js';
import { FileStorage } from './file-storage.js';
import {
  LAB_REPORT_JOB_OPTIONS,
  LAB_REPORT_QUEUE,
} from './lab-report-queue.js';
import { LabReportProcessor } from './lab-report.processor.js';
import { UploadsController } from './uploads.controller.js';
import { UploadsService } from './uploads.service.js';

/** /api/uploads: lab reports, read in the background by services/insights. */
@Module({
  imports: [
    InsightsModule,
    BullModule.registerQueue({
      name: LAB_REPORT_QUEUE,
      defaultJobOptions: LAB_REPORT_JOB_OPTIONS,
    }),
  ],
  controllers: [UploadsController],
  providers: [UploadsService, FileStorage, LabReportProcessor],
})
export class UploadsModule {}
