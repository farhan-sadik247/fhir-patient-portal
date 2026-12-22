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
import type { Bundle, Encounter as FhirEncounter } from '@medplum/fhirtypes';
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
import { parseEncounterSearch } from './encounter-search.js';
import {
  badRequestExample,
  conflictExample,
  encounterBundleExample,
  encounterCreateExample,
  encounterExample,
  encounterFinishExample,
  notFoundExample,
} from './encounter.examples.js';
import { ENCOUNTER_STATUSES, encounterSchema } from './encounter.schema.js';
import { EncounterService } from './encounter.service.js';

/**
 * FHIR REST endpoints for Encounter: create, read, search, update.
 * https://hl7.org/fhir/R4/encounter.html
 *
 * @Roles says which roles may call a route; which encounters they may see or
 * record is decided in EncounterService.
 */
@ApiTags('Encounter')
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
@Controller('fhir/Encounter')
export class EncounterController {
  private readonly baseUrl: string;

  constructor(
    private readonly encounterService: EncounterService,
    config: ConfigService<Env, true>,
  ) {
    this.baseUrl = config
      .get('FHIR_BASE_URL', { infer: true })
      .replace(/\/$/, '');
  }

  /** POST /fhir/Encounter → 201 + Location, 400, 403 or 409. */
  @ApiOperation({
    summary: 'Record a visit',
    description:
      'Practitioners record their own visits, admins any. Leave out ' +
      '`appointment` for a walk-in. A `finished` visit sets its ' +
      'appointment to `fulfilled`.',
  })
  @ApiBody({
    schema: { type: 'object' },
    examples: { encounter: { value: encounterCreateExample } },
  })
  @ApiResponse({
    status: 201,
    description:
      'Created. `Location` header: `[base]/Encounter/[id]/_history/1`',
    content: fhirJson(encounterExample),
  })
  @ApiResponse({
    status: 403,
    description: 'Your role may not do this, or it is not your visit',
    content: fhirJson(forbiddenExample),
  })
  @ApiResponse({
    status: 409,
    description:
      'The appointment already has an encounter, or is cancelled / noshow',
    content: fhirJson(conflictExample),
  })
  @Roles('practitioner', 'admin')
  @Post()
  async create(
    @Body({ schema: encounterSchema }) body: FhirEncounter,
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<FhirEncounter> {
    const encounter = await this.encounterService.create(body, user);
    res.setHeader(
      'Location',
      `${this.baseUrl}/Encounter/${encounter.id}/_history/${encounter.meta?.versionId}`,
    );
    return encounter;
  }

  /** GET /fhir/Encounter?date=ge2026-12-01&status=finished → searchset Bundle. */
  @ApiOperation({
    summary: 'Search encounters',
    description:
      'Returns a `searchset` Bundle, newest first; visits that have not ' +
      'started are at the top. Patients and practitioners only ever get ' +
      'their own. Unknown parameters are ignored. ' +
      'https://hl7.org/fhir/R4/search.html',
  })
  @ApiQuery({
    name: '_id',
    required: false,
    description: 'Encounter id (UUID)',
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
      'Start of the visit, as a UTC day. Prefixes: `eq` (default), `gt`, ' +
      '`lt`, `ge`, `le`. Repeat it for a range. Never matches a visit ' +
      'without a start.',
    example: 'ge2026-12-01',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    description: `One or more of: ${ENCOUNTER_STATUSES.join(', ')}`,
    example: 'finished',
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
    content: fhirJson(encounterBundleExample),
  })
  @Roles('patient', 'practitioner', 'admin')
  @Get()
  async search(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser,
  ): Promise<Bundle<FhirEncounter>> {
    const search = parseEncounterSearch(query);
    const { total, encounters } = await this.encounterService.search(
      search,
      user,
    );
    const links = buildSearchLinks({
      baseUrl: this.baseUrl,
      resourceType: 'Encounter',
      applied: search.applied,
      count: search.count,
      offset: search.offset,
      total,
    });
    return buildBundle(encounters, {
      baseUrl: this.baseUrl,
      total,
      ...links,
    });
  }

  /** GET /fhir/Encounter/:id → 200, 400 (not a UUID) or 404. */
  @ApiOperation({ summary: 'Read an encounter' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, content: fhirJson(encounterExample) })
  @ApiResponse({
    status: 404,
    description: 'No encounter with this id, or it is not yours',
    content: fhirJson(notFoundExample),
  })
  @Roles('patient', 'practitioner', 'admin')
  @Get(':id')
  findById(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<FhirEncounter> {
    return this.encounterService.findById(id, user);
  }

  /** PUT /fhir/Encounter/:id → 200, 400, 403, 404 or 409. */
  @ApiOperation({
    summary: 'Update or finish a visit',
    description:
      'Send the whole resource, as you read it, with your changes. ' +
      '`finished` needs `period.end` and sets the appointment to ' +
      '`fulfilled`. A finished visit cannot be reopened.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({
    schema: { type: 'object' },
    examples: { finish: { value: encounterFinishExample } },
  })
  @ApiResponse({ status: 200, content: fhirJson(encounterExample) })
  @ApiResponse({
    status: 403,
    description: 'Your role may not do this, or it is not your visit',
    content: fhirJson(forbiddenExample),
  })
  @ApiResponse({
    status: 404,
    description: 'No encounter with this id, or it is not yours',
    content: fhirJson(notFoundExample),
  })
  @ApiResponse({
    status: 409,
    description:
      'The appointment is taken, cancelled or noshow, or someone else ' +
      'changed the encounter first',
    content: fhirJson(conflictExample),
  })
  @Roles('practitioner', 'admin')
  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: encounterSchema }) body: FhirEncounter,
    @CurrentUser() user: AuthUser,
  ): Promise<FhirEncounter> {
    // Same FHIR rule as for Patient: the body id must match the URL.
    if (body.id !== id) {
      throw new BadRequestException(
        `Resource id "${body.id ?? ''}" must match the URL id "${id}"`,
      );
    }
    return this.encounterService.update(id, body, user);
  }
}
