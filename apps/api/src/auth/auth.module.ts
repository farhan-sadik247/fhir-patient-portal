import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import type { Env } from '../config/env.schema.js';
import { PatientModule } from '../fhir/patient/patient.module.js';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

/**
 * Register and login (/api/auth/...). Guards come in the next step.
 */
@Module({
  imports: [
    UsersModule, // UsersService (exported there)
    PatientModule, // PatientService (exported there)
    // registerAsync: the options are built by a factory that gets injected
    // services, here ConfigService, because the secret lives in .env and is
    // only known once ConfigModule has loaded it. Like an Angular provider
    // with `useFactory` + `deps`. https://docs.nestjs.com/techniques/configuration#async-configuration
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('JWT_SECRET', { infer: true }),
        signOptions: {
          expiresIn: config.get('JWT_EXPIRES_IN', { infer: true }),
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService],
})
export class AuthModule {}
