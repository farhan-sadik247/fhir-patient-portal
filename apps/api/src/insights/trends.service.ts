import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { toFhirObservation } from '../fhir/observation/observation.mapper.js';
import { observationsVisibleTo } from '../fhir/observation/observation-where.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { InsightsClient, InsightsUnavailableError } from './insights.client.js';
import { storedCode, toReading } from './readings.js';
import type { Trend, TrendQuery } from './trend.schema.js';

/** More points than this don't fit in a chart anyway. */
const MAX_RESULTS = 200;

/** Finds the results a user may see, and lets FastAPI describe them. */
@Injectable()
export class TrendsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly insights: InsightsClient,
  ) {}

  /**
   * The trend of one test of one patient. A patient you may not see gives an
   * empty trend, like the FHIR search.
   */
  async find({ code, patient }: TrendQuery, user: AuthUser): Promise<Trend> {
    const patientId = patient ?? user.patientId;
    if (!patientId) {
      // Never "everyone": a line through several patients means nothing.
      throw new BadRequestException('patient: is required');
    }

    const rows = await this.prisma.observation.findMany({
      where: {
        AND: [
          observationsVisibleTo(user),
          // Only checked results: a misread value must not make a trend.
          { patientId, code: storedCode(code), status: 'final' },
        ],
      },
      orderBy: { effectiveDate: 'desc' }, // the newest, if there are too many
      take: MAX_RESULTS,
    });
    const readings = rows
      .map((row) => toReading(toFhirObservation(row), code))
      .filter((reading) => reading !== undefined);

    try {
      return await this.insights.findTrend(code, readings);
    } catch (error) {
      if (error instanceof InsightsUnavailableError) {
        throw new ServiceUnavailableException(
          'Trends are not available right now. Please try again later.',
        );
      }
      throw error; // a bug on our side: a 500, and it is logged
    }
  }
}
