import type { Observation } from '@medplum/fhirtypes';

/** GET /api/auth/me */
export interface User {
  id: string;
  email: string;
  role: 'patient' | 'practitioner' | 'admin';
  patientId: string | null;
  practitionerId: string | null;
}

/** GET /api/uploads */
export type UploadSummary = Pick<
  Upload,
  'id' | 'status' | 'sampleDate' | 'createdAt'
>;

/** GET /api/insights/trends?code= */
export interface Trend {
  unit: string | null;
  points: { date: string; value: number }[];
  skippedCount: number;
  summary: string;
}

/** GET /api/practitioners/:id/slots?date= */
export interface Slots {
  date: string;
  slots: { start: string; end: string }[];
}

/** GET /api/uploads/:id */
export interface Upload {
  id: string;
  status: 'pending' | 'processing' | 'needs_review' | 'confirmed' | 'failed';
  error: string | null;
  sampleDate: string;
  createdAt: string;
  unmatched: string[];
  observations: Observation[];
}
