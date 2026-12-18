import type { Role } from '../generated/prisma/client.js';

/**
 * The logged-in user, as JwtStrategy puts it on `request.user`.
 * Everything comes from the token, so no database query is needed.
 */
export interface AuthUser {
  userId: string;
  role: Role;
  /** The linked FHIR Patient; null for practitioners and admins. */
  patientId: string | null;
  /** The linked FHIR Practitioner; null for patients and admins. */
  practitionerId: string | null;
}
