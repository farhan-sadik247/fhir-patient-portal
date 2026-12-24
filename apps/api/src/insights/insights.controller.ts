import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import {
  type Trend,
  type TrendQuery,
  trendQuerySchema,
} from './trend.schema.js';
import { TrendsService } from './trends.service.js';

/** For the charts of the frontend, which never calls FastAPI itself. */
@ApiTags('Insights')
@ApiBearerAuth()
@Controller('api/insights')
export class InsightsController {
  constructor(private readonly trendsService: TrendsService) {}

  /** GET /api/insights/trends?code=1558-6 → 200, 400 or 503. */
  @ApiOperation({
    summary: 'How a test result changes over time',
    description:
      'Uses only `final` results. For blood pressure, ask for 8480-6 ' +
      '(systolic) or 8462-4 (diastolic).',
  })
  @ApiQuery({ name: 'code', description: 'LOINC code', example: '1558-6' })
  @ApiQuery({
    name: 'patient',
    required: false,
    description: 'Patient id. Required for practitioners and admins.',
  })
  @ApiResponse({
    status: 200,
    content: {
      'application/json': {
        schema: { type: 'object' },
        example: {
          code: '1558-6',
          unit: 'mg/dL',
          points: [
            { date: '2026-10-01T03:00:00Z', value: 96 },
            { date: '2026-12-17T18:00:00Z', value: 108 },
          ],
          direction: 'rising',
          outOfRangeCount: 1,
          skippedCount: 0,
          summary:
            'Over the last 2 readings the value went up: from 96 to 108 ' +
            'mg/dL. The latest reading is above its reference range.',
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad code, or no patient' })
  @ApiResponse({ status: 401, description: 'Missing or invalid token' })
  @ApiResponse({ status: 503, description: 'The insights service is down' })
  @Roles('patient', 'practitioner', 'admin')
  @Get('trends')
  findTrend(
    @Query({ schema: trendQuerySchema }) query: TrendQuery,
    @CurrentUser() user: AuthUser,
  ): Promise<Trend> {
    return this.trendsService.find(query, user);
  }
}
