import { HealthService } from './health.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

// Unit test: a fake PrismaService with only the one method we use.
describe('HealthService', () => {
  let service: HealthService;
  let prisma: { $queryRaw: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    prisma = { $queryRaw: vi.fn() };
    service = new HealthService(prisma as unknown as PrismaService);
  });

  it('reports the database as up when the test query works', async () => {
    prisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);

    await expect(service.isDatabaseUp()).resolves.toBe(true);
    expect(prisma.$queryRaw).toHaveBeenCalledOnce();
  });

  it('reports the database as down when the test query fails', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('connect ECONNREFUSED'));

    await expect(service.isDatabaseUp()).resolves.toBe(false);
  });
});
