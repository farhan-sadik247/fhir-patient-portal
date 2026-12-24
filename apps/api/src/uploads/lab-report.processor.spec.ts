import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import type { LabReportJob } from './lab-report-queue.js';
import { LabReportProcessor } from './lab-report.processor.js';
import type { UploadsService } from './uploads.service.js';

describe('LabReportProcessor', () => {
  const uploads = { parse: vi.fn(), markFailed: vi.fn() };
  const processor = new LabReportProcessor(
    uploads as unknown as UploadsService,
  );
  const job = (finishedOn?: number) =>
    ({ data: { uploadId: 'u1' }, finishedOn }) as Job<LabReportJob>;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('gives the id to the service', async () => {
    await processor.process(job());
    expect(uploads.parse).toHaveBeenCalledWith('u1');
  });

  it('tells the patient only after the last attempt', async () => {
    await processor.onFailed(job(), new Error('down'));
    expect(uploads.markFailed).not.toHaveBeenCalled();

    await processor.onFailed(job(Date.now()), new Error('down'));
    expect(uploads.markFailed).toHaveBeenCalledWith('u1', expect.any(String));
  });

  it('never throws from the event handler', async () => {
    uploads.markFailed.mockRejectedValue(new Error('database down'));
    await expect(
      processor.onFailed(job(Date.now()), new Error('down')),
    ).resolves.toBeUndefined();
  });
});
