import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AuthUser } from './auth-user.js';

/**
 * `@CurrentUser() user: AuthUser` in a handler = `request.user`.
 * Don't use it on a @Public() route: nobody is logged in there.
 * https://docs.nestjs.com/custom-decorators#param-decorators
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser =>
    context.switchToHttp().getRequest<{ user: AuthUser }>().user,
);
