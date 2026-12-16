import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { HealthController } from './health.controller.js';
import { HealthService } from './health.service.js';

describe('HealthController', () => {
  let controller: HealthController;
  let healthService: { isDatabaseUp: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    healthService = { isDatabaseUp: vi.fn() };

    // useValue: "when someone asks for HealthService, give them this fake".
    // Same as { provide: X, useValue: fake } in Angular's TestBed.
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: HealthService, useValue: healthService }],
    }).compile();

    controller = module.get(HealthController);
  });

  it('returns ok when the database is up', async () => {
    healthService.isDatabaseUp.mockResolvedValue(true);

    await expect(controller.check()).resolves.toEqual({
      status: 'ok',
      database: 'up',
    });
  });

  it('throws 503 when the database is down', async () => {
    healthService.isDatabaseUp.mockResolvedValue(false);

    const result = controller.check();

    await expect(result).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(result).rejects.toMatchObject({
      response: { status: 'error', database: 'down' },
    });
  });
});
