import { type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from './public.decorator.js';

/**
 * "Who are you?" Runs on every route (APP_GUARD in AppModule). No valid
 * token → 401, unless the route is marked @Public().
 * https://docs.nestjs.com/guards
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  override canActivate(context: ExecutionContext) {
    // Look for the label on the method first, then on the controller class.
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(
      IS_PUBLIC_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic) {
      return true;
    }
    // Passport's part: run JwtStrategy, set request.user, or throw a 401.
    return super.canActivate(context);
  }
}
