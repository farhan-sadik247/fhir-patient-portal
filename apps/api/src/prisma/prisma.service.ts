import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import type { Env } from '../config/env.schema.js';

/**
 * The one database client for the whole app.
 *
 * It *is* a PrismaClient (extends it), so other services call
 * `this.prisma.patient.findMany()` directly. Nest creates it once (singleton)
 * and the global PrismaModule lets any module inject it.
 */
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor(config: ConfigService<Env, true>) {
    // Prisma 7 talks to Postgres through a "driver adapter": here the standard
    // `pg` driver. The URL comes from ConfigService, so it's already validated.
    const adapter = new PrismaPg({
      connectionString: config.get('DATABASE_URL', { infer: true }),
    });
    super({ adapter });
  }

  /** Called by Nest once, at startup, after the module's providers are created. */
  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      // $connect() alone may not open a real connection yet, so run a tiny query.
      await this.$queryRaw`SELECT 1`;
    } catch (error) {
      // Fail fast with a message that says what to do. The original Prisma error
      // is kept as `cause`. (Never log DATABASE_URL: it contains the password.)
      throw new Error(
        'Cannot connect to PostgreSQL. Is Docker running? Try `docker compose up -d` and check DATABASE_URL in .env.',
        { cause: error },
      );
    }
    this.logger.log('Connected to PostgreSQL');
  }

  /** Called by Nest at shutdown (needs app.enableShutdownHooks() in main.ts). */
  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Disconnected from PostgreSQL');
  }
}
