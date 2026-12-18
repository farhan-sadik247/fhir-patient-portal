import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Practitioner as FhirPractitioner } from '@medplum/fhirtypes';
import type { AuthUser } from '../../auth/auth-user.js';
import type { Env } from '../../config/env.schema.js';
import { PractitionerController } from './practitioner.controller.js';
import type { PractitionerService } from './practitioner.service.js';

const ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const USER: AuthUser = {
  userId: 'u1',
  role: 'practitioner',
  patientId: null,
  practitionerId: ID,
};
const saved: FhirPractitioner = { resourceType: 'Practitioner', id: ID };

// Unit test: fake service and config. Routing, guards and pipes are covered
// by test/practitioner.e2e-spec.ts.
describe('PractitionerController', () => {
  const service = { findById: vi.fn(), search: vi.fn(), update: vi.fn() };
  const config = { get: () => 'https://api.example/fhir/' };
  const controller = new PractitionerController(
    service as unknown as PractitionerService,
    config as unknown as ConfigService<Env, true>,
  );

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('search wraps the page in a Bundle with self and next links', async () => {
    service.search.mockResolvedValue({ total: 2, practitioners: [saved] });

    const bundle = await controller.search({ active: 'true', _count: '1' });

    const base = 'https://api.example/fhir/Practitioner';
    expect(bundle).toMatchObject({
      type: 'searchset',
      total: 2,
      link: [
        { relation: 'self', url: `${base}?active=true&_count=1&_offset=0` },
        { relation: 'next', url: `${base}?active=true&_count=1&_offset=1` },
      ],
      entry: [{ fullUrl: `${base}/${ID}`, resource: saved }],
    });
  });

  it('update passes the body and the user to the service', async () => {
    service.update.mockResolvedValue(saved);

    await controller.update(ID, saved, USER);

    expect(service.update).toHaveBeenCalledWith(ID, saved, USER);
  });

  it.each([undefined, 'someone-else'])('400 for body id %s', (id) => {
    expect(() => controller.update(ID, { ...saved, id }, USER)).toThrow(
      BadRequestException,
    );
    expect(service.update).not.toHaveBeenCalled();
  });
});
