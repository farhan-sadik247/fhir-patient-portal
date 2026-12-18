import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { JwtPayload } from './../src/auth/auth.service.js';
import type { Role } from './../src/generated/prisma/client.js';

/**
 * A valid token for a made-up user with this role. Signed by the app's own
 * JwtService, so the guards accept it. No User row is needed: the guards
 * trust the token and don't query the database. `patientId`: the Patient
 * record this user owns (patient role only).
 */
export function tokenFor(
  app: INestApplication<App>,
  role: Role,
  patientId: string | null = null,
): Promise<string> {
  const payload: JwtPayload = {
    sub: '00000000-0000-4000-8000-00000000000a',
    role,
    patientId,
  };
  return app.get(JwtService).signAsync(payload);
}

/** Like request(server), but every request is sent as a user with this role. */
export async function loginAs(
  app: INestApplication<App>,
  role: Role,
  patientId: string | null = null,
) {
  const token = await tokenFor(app, role, patientId);
  return request
    .agent(app.getHttpServer())
    .set('Authorization', `Bearer ${token}`);
}
