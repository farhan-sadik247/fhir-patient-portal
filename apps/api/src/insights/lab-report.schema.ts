import { z } from 'zod';

/**
 * What FastAPI answers to POST /parse/lab-report. Also our own service can
 * have a bug, so its answer is checked like any other input.
 * The drafts are not complete yet: see completeDrafts() in uploads/.
 */
export const labReportSchema = z.object({
  observations: z.array(
    z.looseObject({
      // Only a day, and only if the report clearly says it.
      effectiveDateTime: z.iso.date().optional(),
    }),
  ),
  unmatched: z.array(z.string()),
});

export type LabReport = z.infer<typeof labReportSchema>;
