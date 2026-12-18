import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '../generated/prisma/client.js';
import type { AuthUser } from './auth-user.js';
import { ROLES_KEY } from './roles.decorator.js';

/**
 * "May your role do this?" Runs after JwtAuthGuard (order in AppModule),
 * because it needs request.user. Wrong role → 403.
 *
 * Checks the role only, not WHOSE data it is: "patients see only
 * themselves" needs the resource, so that check belongs in the services.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const allowed = this.reflector.getAllAndOverride<Role[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!allowed) {
      return true; // no @Roles(): any logged-in user (or a @Public() route)
    }

    const { user } = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    if (!user || !allowed.includes(user.role)) {
      throw new ForbiddenException('Your role is not allowed to do this');
    }
    return true;
  }
}
