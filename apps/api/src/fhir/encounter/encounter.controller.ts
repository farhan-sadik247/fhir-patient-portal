import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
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
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Encounter as FhirEncounter } from '@medplum/fhirtypes';
import type { Response } from 'express';
import type { AuthUser } from '../../auth/auth-user.js';
import { CurrentUser } from '../../auth/current-user.decorator.js';
import { Roles } from '../../auth/roles.decorator.js';
import type { Env } from '../../config/env.schema.js';
import {
  fhirJson,
  forbiddenExample,
  unauthorizedExample,
} from '../common/swagger-examples.js';
import {
  badRequestExample,
  conflictExample,
  encounterCreateExample,
  encounterExample,
  notFoundExample,
} from './encounter.examples.js';
import { encounterSchema } from './encounter.schema.js';
import { EncounterService } from './encounter.service.js';

/**
 * FHIR REST endpoints for Encounter: create, read.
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
  description: 'Bad request (invalid body or id)',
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
      '`appointment` for a walk-in.',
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
    description: 'The appointment already has an encounter',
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
}
