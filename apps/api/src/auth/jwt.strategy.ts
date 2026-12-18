import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Env } from '../config/env.schema.js';
import type { AuthUser } from './auth-user.js';
import type { JwtPayload } from './auth.service.js';

/**
 * Teaches Passport how to check our tokens. PassportStrategy registers it
 * under the name "jwt"; JwtAuthGuard refers to it by that name.
 * https://docs.nestjs.com/recipes/passport#implementing-passport-jwt
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService<Env, true>) {
    super({
      // Where the token is: the `Authorization: Bearer <token>` header.
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.get('JWT_SECRET', { infer: true }),
      // Only the algorithm we sign with. Never let the token choose.
      algorithms: ['HS256'],
      ignoreExpiration: false,
    });
  }

  /**
   * Passport calls this only AFTER the signature and `exp` were checked.
   * The return value becomes `request.user`.
   */
  validate(payload: JwtPayload): AuthUser {
    return {
      userId: payload.sub,
      role: payload.role,
      patientId: payload.patientId,
      practitionerId: payload.practitionerId,
    };
  }
}
