import { SetMetadata } from '@nestjs/common';
import type { Role } from '../generated/prisma/client.js';

export const ROLES_KEY = 'roles';

/**
 * `@Roles('practitioner', 'admin')`: the user needs ONE of these roles.
 * Only a label; RolesGuard reads it. A typo is a compile error, because
 * Role is the Prisma enum type.
 */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
