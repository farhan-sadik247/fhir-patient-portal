import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Checks whether the app's dependencies are reachable.
 * For now only PostgreSQL; Redis joins in Phase 4.
 *
 * The service knows nothing about HTTP (no status codes): it just answers
 * "is the database up?". The controller decides what that means for the response.
 */
@Injectable()
export class HealthService {
  // PrismaService comes from the global PrismaModule, so HealthModule
  // does not need to import anything to get it.
  constructor(private readonly prisma: PrismaService) {}

  async isDatabaseUp(): Promise<boolean> {
    try {
      // Cheapest possible query: proves the connection works.
      await this.prisma.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }
}
