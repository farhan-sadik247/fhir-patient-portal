import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../../auth/auth-user.js';

/** A Prisma `where` that fits every table with these two columns. */
export interface OwnRecordsWhere {
  patientId?: string;
  practitionerId?: string;
}

/**
 * Which records of a patient and a practitioner this user may see, as a
 * Prisma `where`. Every read and search of such a resource must include it.
 *
 * Written as "who MAY", so a role we forget is refused. A missing link is
 * refused too: in Prisma `{ patientId: undefined }` means NO filter, which
 * would show everyone's records.
 */
export function visibleTo(user: AuthUser): OwnRecordsWhere {
  if (user.role === 'admin') {
    return {};
  }
  if (user.role === 'patient' && user.patientId) {
    return { patientId: user.patientId };
  }
  if (user.role === 'practitioner' && user.practitionerId) {
    return { practitionerId: user.practitionerId };
  }
  throw new ForbiddenException(
    'Your account is not linked to a patient or practitioner',
  );
}
