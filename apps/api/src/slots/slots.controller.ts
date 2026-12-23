import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator.js';
import { TIME_ZONE } from '../common/dhaka-time.js';
import { type TimeRange, slotsQuerySchema } from './slots.js';
import { SlotsService } from './slots.service.js';

export interface SlotsResponse {
  date: string;
  timeZone: string;
  /** Sent as ISO strings in UTC: ready to use as Appointment start and end. */
  slots: TimeRange[];
}

/**
 * A helper for the booking screen, not a FHIR endpoint (FHIR has its own Slot
 * and Schedule resources, which we don't support). So it lives under /api.
 */
@ApiTags('Slots')
@ApiBearerAuth()
@Controller('api/practitioners')
export class SlotsController {
  constructor(private readonly slotsService: SlotsService) {}

  /** GET /api/practitioners/:id/slots?date=2026-12-20 → 200, 400 or 404. */
  @ApiOperation({
    summary: 'Free appointment slots of a practitioner',
    description:
      '20-minute slots between 09:00 and 17:00 in Dhaka, without booked ' +
      'and past ones. Shows free times only, never who booked the others.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Practitioner id' })
  @ApiQuery({
    name: 'date',
    description: 'Day in Dhaka',
    example: '2027-01-20',
  })
  @ApiResponse({
    status: 200,
    content: {
      'application/json': {
        schema: { type: 'object' },
        example: {
          date: '2027-01-20',
          timeZone: TIME_ZONE,
          slots: [
            {
              start: '2027-01-20T03:00:00.000Z',
              end: '2027-01-20T03:20:00.000Z',
            },
          ],
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad id or date' })
  @ApiResponse({ status: 401, description: 'Missing or invalid token' })
  @ApiResponse({ status: 404, description: 'No practitioner with this id' })
  @Roles('patient', 'practitioner', 'admin')
  @Get(':id/slots')
  async findFree(
    @Param('id', ParseUUIDPipe) id: string,
    @Query({ schema: slotsQuerySchema }) { date }: { date: string },
  ): Promise<SlotsResponse> {
    const slots = await this.slotsService.findFree(id, date);
    return { date, timeZone: TIME_ZONE, slots };
  }
}
