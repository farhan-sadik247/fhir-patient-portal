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
  Bundle,
  Observation as FhirObservation,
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
import { parseObservationSearch } from './observation-search.js';
import {
  badRequestExample,
  conflictExample,
  bloodPressureCreateExample,
  labCreateExample,
  notFoundExample,
  observationBundleExample,
  observationCorrectExample,
  observationExample,
} from './observation.examples.js';
import {
  OBSERVATION_CATEGORIES,
  OBSERVATION_STATUSES,
  observationSchema,
} from './observation.schema.js';
import { ObservationService } from './observation.service.js';

/**
 * FHIR REST endpoints for Observation: create, read, search, update.
 * https://hl7.org/fhir/R4/observation.html
 *
 * @Roles says which roles may call a route; which results they may see
 * or record is decided in ObservationService.
 */
@ApiTags('Observation')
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
@Controller('fhir/Observation')
export class ObservationController {
  private readonly baseUrl: string;

  constructor(
    private readonly observationService: ObservationService,
    config: ConfigService<Env, true>,
  ) {
    this.baseUrl = config
      .get('FHIR_BASE_URL', { infer: true })
      .replace(/\/$/, '');
  }

  /** POST /fhir/Observation → 201 + Location, 400 or 403. */
  @ApiOperation({
    summary: 'Record a result',
    description:
      'A lab result or a vital sign. Practitioners record as themself ' +
      '(`performer`), for their own patients; admins for anyone. A result ' +
      'is one of `valueQuantity`, `valueString` or `component`.',
  })
  @ApiBody({
    schema: { type: 'object' },
    examples: {
      lab: { value: labCreateExample },
      bloodPressure: { value: bloodPressureCreateExample },
    },
  })
  @ApiResponse({
    status: 201,
    description:
      'Created. `Location` header: `[base]/Observation/[id]/_history/1`',
    content: fhirJson(observationExample),
  })
  @ApiResponse({
    status: 403,
    description: 'Your role may not do this, or it is not your patient',
    content: fhirJson(forbiddenExample),
  })
  @Roles('practitioner', 'admin')
  @Post()
  async create(
    @Body({ schema: observationSchema }) body: FhirObservation,
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<FhirObservation> {
    const observation = await this.observationService.create(body, user);
    res.setHeader(
      'Location',
      `${this.baseUrl}/Observation/${observation.id}/_history/${observation.meta?.versionId}`,
    );
    return observation;
  }

  /** GET /fhir/Observation?code=1558-6 → searchset Bundle. */
  @ApiOperation({
    summary: 'Search results',
    description:
      'Returns a `searchset` Bundle, newest first. Patients only get their ' +
      'own. Practitioners get all results of their own patients, also ' +
      'those recorded by others. Unknown parameters are ignored. ' +
      'https://hl7.org/fhir/R4/search.html',
  })
  @ApiQuery({
    name: '_id',
    required: false,
    description: 'Observation id (UUID)',
  })
  @ApiQuery({
    name: 'patient',
    required: false,
    description: '`<UUID>` or `Patient/<UUID>`',
  })
  @ApiQuery({
    name: 'category',
    required: false,
    description: `One or more of: ${OBSERVATION_CATEGORIES.join(', ')}`,
    example: 'laboratory',
  })
  @ApiQuery({
    name: 'code',
    required: false,
    description:
      'Which test: a LOINC code, `1558-6` or `http://loinc.org|1558-6`',
  })
  @ApiQuery({
    name: 'date',
    required: false,
    description:
      'When it was measured, as a UTC day. Prefixes: `eq` (default), `gt`, ' +
      '`lt`, `ge`, `le`. Repeat it for a range.',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    description: `One or more of: ${OBSERVATION_STATUSES.join(', ')}`,
    example: 'final',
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
    content: fhirJson(observationBundleExample),
  })
  @Roles('patient', 'practitioner', 'admin')
  @Get()
  async search(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser,
  ): Promise<Bundle<FhirObservation>> {
    const search = parseObservationSearch(query);
    const { total, observations } = await this.observationService.search(
      search,
      user,
    );
    const links = buildSearchLinks({
      baseUrl: this.baseUrl,
      resourceType: 'Observation',
      applied: search.applied,
      count: search.count,
      offset: search.offset,
      total,
    });
    return buildBundle(observations, {
      baseUrl: this.baseUrl,
      total,
      ...links,
    });
  }

  /** GET /fhir/Observation/:id → 200, 400 (not a UUID) or 404. */
  @ApiOperation({ summary: 'Read a result' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, content: fhirJson(observationExample) })
  @ApiResponse({
    status: 404,
    description: 'No result with this id, or you may not see it',
    content: fhirJson(notFoundExample),
  })
  @Roles('patient', 'practitioner', 'admin')
  @Get(':id')
  findById(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<FhirObservation> {
    return this.observationService.findById(id, user);
  }

  /** PUT /fhir/Observation/:id → 200, 400, 403, 404 or 409. */
  @ApiOperation({
    summary: 'Correct or cancel a result',
    description:
      'Send the whole resource, as you read it, with your changes. Only the ' +
      'doctor who recorded it, or an admin. The patient cannot change. ' +
      '`cancelled` is the end, and `final` cannot go back to `preliminary`.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({
    schema: { type: 'object' },
    examples: { correct: { value: observationCorrectExample } },
  })
  @ApiResponse({ status: 200, content: fhirJson(observationExample) })
  @ApiResponse({
    status: 403,
    description: 'Your role may not do this, or someone else recorded it',
    content: fhirJson(forbiddenExample),
  })
  @ApiResponse({
    status: 404,
    description: 'No result with this id, or you may not see it',
    content: fhirJson(notFoundExample),
  })
  @ApiResponse({
    status: 409,
    description: 'Someone else changed the result first',
    content: fhirJson(conflictExample),
  })
  @Roles('practitioner', 'admin')
  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: observationSchema }) body: FhirObservation,
    @CurrentUser() user: AuthUser,
  ): Promise<FhirObservation> {
    // Same FHIR rule as for Patient: the body id must match the URL.
    if (body.id !== id) {
      throw new BadRequestException(
        `Resource id "${body.id ?? ''}" must match the URL id "${id}"`,
      );
    }
    return this.observationService.update(id, body, user);
  }
}
