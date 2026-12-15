import { ConfigService } from '@nestjs/config';
import { PrismaService } from './prisma.service.js';
import type { Env } from '../config/env.schema.js';

// Unit test: no real database. We replace the methods that would talk to
// Postgres with vi.fn() fakes and only check that our hooks call them.
describe('PrismaService', () => {
  let service: PrismaService;
  let config: { get: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    config = {
      get: vi.fn(() => 'postgresql://user:pass@localhost:5432/test'),
    };
    // Creating the client does not connect yet, so this is safe without Postgres.
    service = new PrismaService(config as unknown as ConfigService<Env, true>);
  });

  it('reads DATABASE_URL from ConfigService', () => {
    expect(config.get).toHaveBeenCalledWith('DATABASE_URL', { infer: true });
  });

  it('connects and runs a test query on module init', async () => {
    const connect = vi.spyOn(service, '$connect').mockResolvedValue();
    const query = vi.spyOn(service, '$queryRaw').mockResolvedValue([]);

    await service.onModuleInit();

    expect(connect).toHaveBeenCalledOnce();
    expect(query).toHaveBeenCalledOnce();
  });

  it('fails if the test query fails (database down)', async () => {
    vi.spyOn(service, '$connect').mockResolvedValue();
    vi.spyOn(service, '$queryRaw').mockRejectedValue(
      new Error('connect ECONNREFUSED'),
    );

    const result = service.onModuleInit();

    await expect(result).rejects.toThrow('Cannot connect to PostgreSQL');
    // The original error is kept as `cause`, for debugging.
    await expect(result).rejects.toMatchObject({
      cause: { message: 'connect ECONNREFUSED' },
    });
  });

  it('disconnects on module destroy', async () => {
    const disconnect = vi.spyOn(service, '$disconnect').mockResolvedValue();

    await service.onModuleDestroy();

    expect(disconnect).toHaveBeenCalledOnce();
  });
});
