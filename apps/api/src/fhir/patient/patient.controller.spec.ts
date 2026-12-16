import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Patient as FhirPatient } from '@medplum/fhirtypes';
import type { Response } from 'express';
import type { Env } from '../../config/env.schema.js';
import { PatientController } from './patient.controller.js';
import type { PatientService } from './patient.service.js';

const ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

const saved: FhirPatient = {
  resourceType: 'Patient',
  id: ID,
  meta: { versionId: '1', lastUpdated: '2026-12-16T10:00:00.000Z' },
};

// Unit test: fake service and config. Routing, pipes and status codes are
// Nest's job and are covered by the e2e test (test/patient.e2e-spec.ts).
describe('PatientController', () => {
  let controller: PatientController;
  let service: {
    create: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    search: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    service = {
      create: vi.fn(),
      findById: vi.fn(),
      update: vi.fn(),
      search: vi.fn(),
    };
    // Trailing slash on purpose: the controller must not produce "fhir//Patient".
    const config = {
      get: vi.fn().mockReturnValue('https://api.example/fhir/'),
    };
    controller = new PatientController(
      service as unknown as PatientService,
      config as unknown as ConfigService<Env, true>,
    );
  });

  describe('create', () => {
    it('sets Location to the new version and returns the patient', async () => {
      service.create.mockResolvedValue(saved);
      const res = { setHeader: vi.fn() };

      const result = await controller.create(
        { resourceType: 'Patient' },
        res as unknown as Response,
      );

      expect(result).toBe(saved);
      expect(res.setHeader).toHaveBeenCalledWith(
        'Location',
        `https://api.example/fhir/Patient/${ID}/_history/1`,
      );
    });

    it.each([
      ['an empty body', undefined],
      ['another resource type', { resourceType: 'Observation' }],
      ['an array', [{ resourceType: 'Patient' }]],
    ])('rejects %s with 400', async (_label, body) => {
      const res = { setHeader: vi.fn() };

      await expect(
        controller.create(body, res as unknown as Response),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(service.create).not.toHaveBeenCalled();
    });
  });

  describe('search', () => {
    it('parses the query and wraps the page in a searchset Bundle', async () => {
      service.search.mockResolvedValue({ total: 3, patients: [saved] });

      const bundle = await controller.search({
        family: 'kh',
        foo: 'ignored',
        _count: '1',
      });

      expect(service.search).toHaveBeenCalledWith(
        expect.objectContaining({ count: 1, offset: 0 }),
      );
      expect(bundle).toMatchObject({
        resourceType: 'Bundle',
        type: 'searchset',
        total: 3,
        link: [
          {
            relation: 'self',
            url: 'https://api.example/fhir/Patient?family=kh&_count=1&_offset=0',
          },
          {
            relation: 'next',
            url: 'https://api.example/fhir/Patient?family=kh&_count=1&_offset=1',
          },
        ],
        entry: [
          {
            fullUrl: `https://api.example/fhir/Patient/${ID}`,
            resource: saved,
          },
        ],
      });
    });

    it('rejects a bad parameter before calling the service', async () => {
      await expect(
        controller.search({ birthdate: 'banana' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(service.search).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('passes the patient to the service when the ids match', async () => {
      service.update.mockResolvedValue(saved);
      const body = { resourceType: 'Patient', id: ID };

      await controller.update(ID, body);

      expect(service.update).toHaveBeenCalledWith(ID, body);
    });

    it.each([
      ['missing', { resourceType: 'Patient' }],
      ['different', { resourceType: 'Patient', id: 'someone-else' }],
    ])('rejects a %s body id with 400', (_label, body) => {
      expect(() => controller.update(ID, body)).toThrow(BadRequestException);
      expect(service.update).not.toHaveBeenCalled();
    });
  });
});
