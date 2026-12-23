import type {
  MedicationRequest as FhirMedicationRequest,
  TimingRepeat,
} from '@medplum/fhirtypes';
import { addDays, dhakaMoment } from '../common/dhaka-time.js';

/** The parts of FHIR's `timing.repeat` that we support (see the schema). */
export interface DoseSchedule {
  /** First and last day, both included: YYYY-MM-DD. */
  start: string;
  end: string;
  /** 1 = every day, 2 = every second day. */
  period: number;
  /** Times in Dhaka: HH:MM:SS. */
  timeOfDay: string[];
}

/** Every moment of a schedule, day by day. Pure: no clock, no database. */
export function momentsOf(schedule: DoseSchedule): Date[] {
  const { start, end, period, timeOfDay } = schedule;
  const moments: Date[] = [];
  // YYYY-MM-DD sorts like text, so `<=` compares the days.
  for (let day = start; day <= end; day = addDays(day, period)) {
    for (const time of timeOfDay) {
      moments.push(dhakaMoment(day, time));
    }
  }
  return moments;
}

/**
 * When the patient still has to take this medicine: the doses after `now`,
 * earliest first. Empty for an ended prescription and for "when needed".
 *
 * `now` is a parameter, so a test can choose it.
 */
export function upcomingDoses(
  request: FhirMedicationRequest,
  now: Date,
): Date[] {
  if (request.status !== 'active') {
    return [];
  }

  // A Set of numbers: two instructions for the same moment are one reminder.
  // (Two Date objects are never equal, their numbers are.)
  const times = new Set<number>();
  for (const instruction of request.dosageInstruction ?? []) {
    const schedule = readSchedule(instruction.timing?.repeat);
    if (!schedule) continue;
    for (const moment of momentsOf(schedule)) {
      if (moment > now) times.add(moment.getTime());
    }
  }
  return [...times].sort((a, b) => a - b).map((time) => new Date(time));
}

/** FHIR `repeat` → DoseSchedule. `undefined` = "when needed". */
function readSchedule(
  repeat: TimingRepeat | undefined,
): DoseSchedule | undefined {
  if (!repeat) {
    return undefined;
  }
  const { period, timeOfDay, boundsPeriod } = repeat;
  if (!period || !timeOfDay || !boundsPeriod?.start || !boundsPeriod.end) {
    // medicationRequestSchema guarantees all four, so this is a bug in our
    // code. Better an error than a patient without reminders.
    throw new Error('timing.repeat without a period, timeOfDay or bounds');
  }
  return {
    start: boundsPeriod.start,
    end: boundsPeriod.end,
    period,
    timeOfDay,
  };
}
