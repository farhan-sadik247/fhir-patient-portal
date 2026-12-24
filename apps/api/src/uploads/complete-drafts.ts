import { dayInDhaka, dhakaMoment } from '../common/dhaka-time.js';
import {
  type ObservationInput,
  observationSchema,
} from '../fhir/observation/observation.schema.js';
import type { LabReport } from '../insights/lab-report.schema.js';

/**
 * FastAPI's drafts → complete Observations that pass the same schema as
 * POST /fhir/Observation.
 *
 * The date: the report's own one, or else what the patient entered. We know
 * only the day, so we store the start of that day in Dhaka.
 */
export function completeDrafts(
  drafts: LabReport['observations'],
  patientId: string,
  sampleDate: string,
  now = new Date(),
): ObservationInput[] {
  const today = dayInDhaka(now);

  return drafts.map((draft) => {
    const reported = draft.effectiveDateTime;
    // A day in the future is a mistake in the report, or in reading it.
    const day = reported && reported <= today ? reported : sampleDate;

    return observationSchema.parse({
      ...draft,
      // Set by us, whatever the answer says: whose result it is, and that
      // nobody has checked it.
      status: 'preliminary',
      subject: { reference: `Patient/${patientId}` },
      effectiveDateTime: dhakaMoment(day, '00:00:00').toISOString(),
    });
  });
}
