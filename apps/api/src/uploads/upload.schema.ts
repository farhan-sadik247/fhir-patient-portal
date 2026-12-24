import { z } from 'zod';
import { dayInDhaka } from '../common/dhaka-time.js';

/** The text fields of POST /api/uploads/lab-report (the file comes apart). */
export const uploadSchema = z.object({
  sampleDate: z.iso
    .date({ error: 'must be a real date as YYYY-MM-DD' })
    // YYYY-MM-DD sorts like a date, so comparing the texts is enough.
    .refine((day) => day <= dayInDhaka(new Date()), {
      error: 'must not be in the future',
    }),
});

export type UploadInput = z.infer<typeof uploadSchema>;

/**
 * The body of POST /api/uploads/:id/confirm: the results that are correct.
 * An empty list is allowed: "none of them is".
 */
export const confirmSchema = z.object({
  observationIds: z.array(z.uuid({ error: 'must be a UUID' })).max(200),
});

export type ConfirmInput = z.infer<typeof confirmSchema>;
