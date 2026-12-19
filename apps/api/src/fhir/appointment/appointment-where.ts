import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../../auth/auth-user.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { AppointmentSearch } from './appointment-search.js';

/**
 * Which appointments this user may see, as a Prisma `where`. Every read and
 * search must include it.
 *
 * Written as "who MAY", so a role we forget is refused. A missing link is
 * refused too: in Prisma `{ patientId: undefined }` means NO filter, which
 * would show everyone's appointments.
 */
export function visibleTo(user: AuthUser): Prisma.AppointmentWhereInput {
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

/**
 * AppointmentSearch → Prisma `where`. Each AND-group becomes one entry in
 * `AND`, and the access rule is always one of them, so no search parameter
 * can widen it.
 */
export function buildAppointmentWhere(
  search: AppointmentSearch,
  user: AuthUser,
): Prisma.AppointmentWhereInput {
  const and: Prisma.AppointmentWhereInput[] = [visibleTo(user)];

  for (const ids of search.ids) {
    and.push({ id: { in: ids } });
  }
  for (const ids of search.patientIds) {
    and.push({ patientId: { in: ids } });
  }
  for (const ids of search.practitionerIds) {
    and.push({ practitionerId: { in: ids } });
  }
  for (const group of search.dates) {
    and.push({ OR: group.map((bound) => ({ start: bound })) });
  }
  for (const statuses of search.statuses) {
    and.push({ status: { in: statuses } });
  }

  return { AND: and };
}
