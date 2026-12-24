import type { MedicationRequest } from '@medplum/fhirtypes';
import { today } from './dates';

/**
 * Nobody sets a prescription to "completed" when its last day is over, so the
 * status alone is not enough. YYYY-MM-DD can be compared as text.
 */
export function isCurrent({
  status,
  dosageInstruction,
}: MedicationRequest): boolean {
  const end = dosageInstruction?.[0]?.timing?.repeat?.boundsPeriod?.end;
  return status === 'active' && (!end || end >= today());
}
