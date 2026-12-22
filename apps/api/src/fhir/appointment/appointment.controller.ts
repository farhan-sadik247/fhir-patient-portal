import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type {
  Appointment as FhirAppointment,
  Bundle,
} from '@medplum/fhirtypes';
import type { Response } from 'express';
import type { AuthUser } from '../../auth/auth-user.js';
import { CurrentUser } from '../../auth/current-user.decorator.js';
import { Roles } from '../../auth/roles.decorator.js';
import type { Env } from '../../config/env.schema.js';
import { buildBundle } from '../common/bundle.js';
import { buildSearchLinks } from '../common/search-links.js';
import {
  fhirJson,
  forbiddenExample,
  unauthorizedExample,
} from '../common/swagger-examples.js';
import { parseAppointmentSearch } from './appointment-search.js';
import {
  appointmentBundleExample,
  appointmentCancelExample,
  appointmentCreateExample,
  appointmentExample,
  badRequestExample,
  conflictExample,
  notFoundExample,
} from './appointment.examples.js';
import {
  APPOINTMENT_STATUSES,
  appointmentSchema,
} from './appointment.schema.js';
import { AppointmentService } from './appointment.service.js';

/**
 * FHIR REST endpoints for Appointment: create (book), read, search, update.
 * https://hl7.org/fhir/R4/appointment.html
 *
 * @Roles says which roles may call a route; which appointments they may see
 * or book is decided in AppointmentService.
 */
@ApiTags('Appointment')
@ApiBearerAuth()
@ApiConsumes('application/fhir+json', 'application/json')
@ApiProduces('application/fhir+json')
@ApiResponse({
  status: 400,
  description: 'Bad request (invalid body, id or search value)',
  content: fhirJson(badRequestExample),
})
@ApiResponse({
  status: 401,
  description: 'Missing, invalid or expired token',
  content: fhirJson(unauthorizedExample),
})
@Controller('fhir/Appointment')
export class AppointmentController {
  private readonly baseUrl: string;

  constructor(
    private readonly appointmentService: AppointmentService,
    config: ConfigService<Env, true>,
  ) {
    this.baseUrl = config
      .get('FHIR_BASE_URL', { infer: true })
      .replace(/\/$/, '');
  }

  /** POST /fhir/Appointment → 201 + Location, 400, 403 or 409. */
  @ApiOperation({
    summary: 'Book an appointment',
    description:
      'Status must be `booked`. Patients book for themselves, and only a ' +
      'time from `GET /api/practitioners/{id}/slots`. Admins book any ' +
      'future time for anyone.',
  })
  @ApiBody({
    schema: { type: 'object' },
    examples: { appointment: { value: appointmentCreateExample } },
  })
  @ApiResponse({
    status: 201,
    description:
      'Booked. `Location` header: `[base]/Appointment/[id]/_history/1`',
    content: fhirJson(appointmentExample),
  })
  @ApiResponse({
    status: 403,
    description: 'Your role may not do this, or it is for another patient',
    content: fhirJson(forbiddenExample),
  })
  @ApiResponse({
    status: 409,
    description: 'The practitioner is busy at this time',
    content: fhirJson(conflictExample),
  })
  @Roles('patient', 'admin')
  @Post()
  async create(
    @Body({ schema: appointmentSchema }) body: FhirAppointment,
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<FhirAppointment> {
    const appointment = await this.appointmentService.create(body, user);
    res.setHeader(
      'Location',
      `${this.baseUrl}/Appointment/${appointment.id}/_history/${appointment.meta?.versionId}`,
    );
    return appointment;
  }

  /** GET /fhir/Appointment?date=ge2026-12-20&status=booked → searchset Bundle. */
  @ApiOperation({
    summary: 'Search appointments',
    description:
      'Returns a `searchset` Bundle, earliest first. Patients and ' +
      'practitioners only ever get their own appointments. Unknown ' +
      'parameters are ignored. https://hl7.org/fhir/R4/search.html',
  })
  @ApiQuery({
    name: '_id',
    required: false,
    description: 'Appointment id (UUID)',
  })
  @ApiQuery({
    name: 'patient',
    required: false,
    description: '`<UUID>` or `Patient/<UUID>`',
  })
  @ApiQuery({
    name: 'practitioner',
    required: false,
    description: '`<UUID>` or `Practitioner/<UUID>`',
  })
  @ApiQuery({
    name: 'date',
    required: false,
    description:
      'Start date, as a UTC day. Prefixes: `eq` (default), `gt`, `lt`, ' +
      '`ge`, `le`. Repeat it for a range.',
    example: 'ge2026-12-20',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    description: `One or more of: ${APPOINTMENT_STATUSES.join(', ')}`,
    example: 'booked',
  })
  @ApiQuery({
    name: '_count',
    required: false,
    type: Number,
    description: 'Page size. Default 20, max 100.',
  })
  @ApiQuery({
    name: '_offset',
    required: false,
    type: Number,
    description: 'Results to skip. Default 0.',
  })
  @ApiResponse({
    status: 200,
    description: 'A searchset Bundle (with a `next` link if there are more)',
    content: fhirJson(appointmentBundleExample),
  })
  @Roles('patient', 'practitioner', 'admin')
  @Get()
  async search(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser,
  ): Promise<Bundle<FhirAppointment>> {
    const search = parseAppointmentSearch(query);
    const { total, appointments } = await this.appointmentService.search(
      search,
      user,
    );
    const links = buildSearchLinks({
      baseUrl: this.baseUrl,
      resourceType: 'Appointment',
      applied: search.applied,
      count: search.count,
      offset: search.offset,
      total,
    });
    return buildBundle(appointments, {
      baseUrl: this.baseUrl,
      total,
      ...links,
    });
  }

  /** GET /fhir/Appointment/:id → 200, 400 (not a UUID) or 404. */
  @ApiOperation({ summary: 'Read an appointment' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, content: fhirJson(appointmentExample) })
  @ApiResponse({
    status: 404,
    description: 'No appointment with this id, or it is not yours',
    content: fhirJson(notFoundExample),
  })
  @Roles('patient', 'practitioner', 'admin')
  @Get(':id')
  findById(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<FhirAppointment> {
    return this.appointmentService.findById(id, user);
  }

  /** PUT /fhir/Appointment/:id → 200, 400, 403, 404 or 409. */
  @ApiOperation({
    summary: 'Update or cancel an appointment',
    description:
      'Send the whole resource, as you read it, with your change. Patients ' +
      'may only set a `booked` appointment that has not started to ' +
      '`cancelled`. Practitioners may change the status. Admins may change ' +
      'anything.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({
    schema: { type: 'object' },
    examples: { cancel: { value: appointmentCancelExample } },
  })
  @ApiResponse({ status: 200, content: fhirJson(appointmentExample) })
  @ApiResponse({
    status: 403,
    description: 'Your role may not make this change',
    content: fhirJson(forbiddenExample),
  })
  @ApiResponse({
    status: 404,
    description: 'No appointment with this id, or it is not yours',
    content: fhirJson(notFoundExample),
  })
  @ApiResponse({
    status: 409,
    description: 'The practitioner is busy, or someone else changed it first',
    content: fhirJson(conflictExample),
  })
  @Roles('patient', 'practitioner', 'admin')
  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: appointmentSchema }) body: FhirAppointment,
    @CurrentUser() user: AuthUser,
  ): Promise<FhirAppointment> {
    // Same FHIR rule as for Patient: the body id must match the URL.
    if (body.id !== id) {
      throw new BadRequestException(
        `Resource id "${body.id ?? ''}" must match the URL id "${id}"`,
      );
    }
    return this.appointmentService.update(id, body, user);
  }
}
