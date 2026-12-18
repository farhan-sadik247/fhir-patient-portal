import {
  type ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import type { Role } from '../generated/prisma/client.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { Public } from './public.decorator.js';
import { Roles } from './roles.decorator.js';
import { RolesGuard } from './roles.guard.js';

// Real decorators on real classes, so the tests cover label + guard together.
class LockedController {
  plain() {}

  @Public()
  open() {}

  @Roles('practitioner', 'admin')
  staff() {}
}

@Roles('admin')
class AdminController {
  inherited() {}

  @Roles('patient')
  overridden() {}
}

@Public()
class OpenController {
  inherited() {}
}

/** The small part of ExecutionContext that the guards use. */
function contextFor(
  controller: new () => object,
  method: string,
  role?: Role,
): ExecutionContext {
  const request = {
    user: role && { userId: 'u1', role, patientId: null, practitionerId: null },
  };
  return {
    getClass: () => controller,
    getHandler: () =>
      (controller.prototype as Record<string, () => void>)[method],
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('JwtAuthGuard', () => {
  const guard = new JwtAuthGuard(new Reflector());
  // Passport's own check, faked: here we only test WHEN it's used.
  // The real one is covered by test/access.e2e-spec.ts.
  const passportCheck = vi.spyOn(AuthGuard('jwt').prototype, 'canActivate');

  beforeEach(() => {
    passportCheck.mockReset();
    passportCheck.mockRejectedValue(new UnauthorizedException());
  });

  afterAll(() => {
    passportCheck.mockRestore();
  });

  it('@Public() on the method skips the token check', () => {
    expect(guard.canActivate(contextFor(LockedController, 'open'))).toBe(true);
    expect(passportCheck).not.toHaveBeenCalled();
  });

  it('@Public() on the class skips it for every method', () => {
    expect(guard.canActivate(contextFor(OpenController, 'inherited'))).toBe(
      true,
    );
    expect(passportCheck).not.toHaveBeenCalled();
  });

  it('without @Public(), Passport decides', async () => {
    await expect(
      guard.canActivate(contextFor(LockedController, 'plain')),
    ).rejects.toThrow(UnauthorizedException);
    expect(passportCheck).toHaveBeenCalledOnce();
  });
});

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  it('no @Roles(): allowed for any role', () => {
    const context = contextFor(LockedController, 'plain', 'patient');
    expect(guard.canActivate(context)).toBe(true);
  });

  it.each(['practitioner', 'admin'] as const)(
    'allows a listed role: %s',
    (role) => {
      const context = contextFor(LockedController, 'staff', role);
      expect(guard.canActivate(context)).toBe(true);
    },
  );

  it('403 for a role that is not listed', () => {
    const context = contextFor(LockedController, 'staff', 'patient');
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('403 when there is no user at all', () => {
    const context = contextFor(LockedController, 'staff');
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('a class-level @Roles() covers its methods', () => {
    const context = contextFor(AdminController, 'inherited', 'patient');
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('a method-level @Roles() replaces the class-level one', () => {
    expect(
      guard.canActivate(contextFor(AdminController, 'overridden', 'patient')),
    ).toBe(true);
    expect(() =>
      guard.canActivate(contextFor(AdminController, 'overridden', 'admin')),
    ).toThrow(ForbiddenException);
  });
});
