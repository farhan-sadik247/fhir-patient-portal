import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { HealthService } from './health.service.js';

export interface HealthResponse {
  status: 'ok' | 'error';
  database: 'up' | 'down';
}

/**
 * GET /api/health: public endpoint for Docker, load balancers and uptime checks.
 *
 * The path is set here ('api/health') instead of with app.setGlobalPrefix('api'),
 * because a global prefix would also move the FHIR routes, which live under /fhir.
 */
@Controller('api/health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  async check(): Promise<HealthResponse> {
    const databaseUp = await this.healthService.isDatabaseUp();

    if (!databaseUp) {
      // 503 Service Unavailable: "I'm running, but I can't do my job right now".
      // Passing an object makes Nest send exactly this object as the JSON body.
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'down',
      } satisfies HealthResponse);
    }

    // A plain object returned from a handler is sent as JSON with status 200.
    return { status: 'ok', database: 'up' };
  }
}
