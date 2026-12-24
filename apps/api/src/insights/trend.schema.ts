import { z } from 'zod';
import {
  BLOOD_PRESSURE,
  DIASTOLIC,
  LOINC_PATTERN,
  SYSTOLIC,
} from '../fhir/observation/loinc.js';

/** The query of GET /api/insights/trends. */
export const trendQuerySchema = z.object({
  code: z
    .string({ error: 'is required, a LOINC code like 1558-6' })
    .regex(LOINC_PATTERN, { error: 'must be a LOINC code like 1558-6' })
    .refine((code) => code !== BLOOD_PRESSURE, {
      error: `blood pressure is two values: use ${SYSTOLIC} (systolic) or ${DIASTOLIC} (diastolic)`,
    }),
  // Patients may leave it out: they mean themself.
  patient: z.uuid({ error: 'must be a UUID' }).optional(),
});

export type TrendQuery = z.infer<typeof trendQuerySchema>;

/** What FastAPI answers to POST /insights/trends. We return it unchanged. */
export const trendSchema = z.object({
  code: z.string(),
  /** Of all points; null without points. */
  unit: z.string().nullable(),
  points: z.array(
    z.object({ date: z.iso.datetime({ offset: true }), value: z.number() }),
  ),
  direction: z.enum(['rising', 'falling', 'stable', 'unknown']),
  outOfRangeCount: z.number(),
  /** Results left out because they have another unit than the newest one. */
  skippedCount: z.number(),
  summary: z.string(),
});

export type Trend = z.infer<typeof trendSchema>;
