import type { DefaultJobOptions } from 'bullmq';

/** The queue between the upload (adds) and LabReportProcessor (reads). */
export const LAB_REPORT_QUEUE = 'lab-report';

/** Only the id: the file and the results don't belong in Redis. */
export interface LabReportJob {
  uploadId: string;
}

export const LAB_REPORT_JOB_OPTIONS: DefaultJobOptions = {
  // Try 3 times: at once, after 10 seconds, and 20 seconds after that.
  attempts: 3,
  backoff: { type: 'exponential', delay: 10_000 },
  removeOnComplete: true, // the UploadJob row has the result
  removeOnFail: { age: 7 * 24 * 60 * 60 }, // seconds; kept to look at
};
