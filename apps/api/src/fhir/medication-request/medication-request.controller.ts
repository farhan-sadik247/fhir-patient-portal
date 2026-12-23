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
  MedicationRequest as FhirMedicationRequest,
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
import { parseMedicationRequestSearch } from './medication-request-search.js';
import {
  badRequestExample,
  conflictExample,
  medicationRequestBundleExample,
  medicationRequestCreateExample,
  medicationRequestExample,
  medicationRequestStopExample,
  notFoundExample,
} from './medication-request.examples.js';
import {
  MEDICATION_REQUEST_STATUSES,
  medicationRequestSchema,
} from './medication-request.schema.js';
import { MedicationRequestService } from './medication-request.service.js';

/**
 * FHIR REST endpoints for MedicationRequest: create, read, search, update.
 * https://hl7.org/fhir/R4/medicationrequest.html
 *
 * @Roles says which roles may call a route; which prescriptions they may see
 * or write is decided in MedicationRequestService.
 */
@ApiTags('MedicationRequest')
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
@Controller('fhir/MedicationRequest')
export class MedicationRequestController {
  private readonly baseUrl: string;

  constructor(
    private readonly medicationRequestService: MedicationRequestService,
    config: ConfigService<Env, true>,
  ) {
    this.baseUrl = config
      .get('FHIR_BASE_URL', { infer: true })
      .replace(/\/$/, '');
  }

  /** POST /fhir/MedicationRequest → 201 + Location, 400 or 403. */
  @ApiOperation({
    summary: 'Write a prescription',
    description:
      'One medicine per prescription. Practitioners prescribe as themself, ' +
      'for their own patients; admins for anyone. Leave out `timing` for a ' +
      '"when needed" medicine.',
  })
  @ApiBody({
    schema: { type: 'object' },
    examples: { prescription: { value: medicationRequestCreateExample } },
  })
  @ApiResponse({
    status: 201,
    description:
      'Created. `Location` header: `[base]/MedicationRequest/[id]/_history/1`',
    content: fhirJson(medicationRequestExample),
  })
  @ApiResponse({
    status: 403,
    description: 'Your role may not do this, or it is not your patient',
    content: fhirJson(forbiddenExample),
  })
  @Roles('practitioner', 'admin')
  @Post()
  async create(
    @Body({ schema: medicationRequestSchema }) body: FhirMedicationRequest,
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<FhirMedicationRequest> {
    const request = await this.medicationRequestService.create(body, user);
    res.setHeader(
      'Location',
      `${this.baseUrl}/MedicationRequest/${request.id}/_history/${request.meta?.versionId}`,
    );
    return request;
  }

  /** GET /fhir/MedicationRequest?status=active → searchset Bundle. */
  @ApiOperation({
    summary: 'Search prescriptions',
    description:
      'Returns a `searchset` Bundle, newest first. Patients only get their ' +
      'own. Practitioners get all prescriptions of their own patients, also ' +
      'those of other doctors. Unknown parameters are ignored. ' +
      'https://hl7.org/fhir/R4/search.html',
  })
  @ApiQuery({
    name: '_id',
    required: false,
    description: 'MedicationRequest id (UUID)',
  })
  @ApiQuery({
    name: 'patient',
    required: false,
    description: '`<UUID>` or `Patient/<UUID>`',
  })
  @ApiQuery({
    name: 'requester',
    required: false,
    description: 'Who prescribed: `<UUID>` or `Practitioner/<UUID>`',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    description: `One or more of: ${MEDICATION_REQUEST_STATUSES.join(', ')}`,
    example: 'active',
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
    content: fhirJson(medicationRequestBundleExample),
  })
  @Roles('patient', 'practitioner', 'admin')
  @Get()
  async search(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser,
  ): Promise<Bundle<FhirMedicationRequest>> {
    const search = parseMedicationRequestSearch(query);
    const { total, requests } = await this.medicationRequestService.search(
      search,
      user,
    );
    const links = buildSearchLinks({
      baseUrl: this.baseUrl,
      resourceType: 'MedicationRequest',
      applied: search.applied,
      count: search.count,
      offset: search.offset,
      total,
    });
    return buildBundle(requests, { baseUrl: this.baseUrl, total, ...links });
  }

  /** GET /fhir/MedicationRequest/:id → 200, 400 (not a UUID) or 404. */
  @ApiOperation({ summary: 'Read a prescription' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, content: fhirJson(medicationRequestExample) })
  @ApiResponse({
    status: 404,
    description: 'No prescription with this id, or you may not see it',
    content: fhirJson(notFoundExample),
  })
  @Roles('patient', 'practitioner', 'admin')
  @Get(':id')
  findById(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<FhirMedicationRequest> {
    return this.medicationRequestService.findById(id, user);
  }

  /** PUT /fhir/MedicationRequest/:id → 200, 400, 403, 404 or 409. */
  @ApiOperation({
    summary: 'Change or stop a prescription',
    description:
      'Send the whole resource, as you read it, with your changes. Only the ' +
      'doctor who wrote it, or an admin. The patient cannot change, and an ' +
      'ended prescription cannot become `active` again.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({
    schema: { type: 'object' },
    examples: { stop: { value: medicationRequestStopExample } },
  })
  @ApiResponse({ status: 200, content: fhirJson(medicationRequestExample) })
  @ApiResponse({
    status: 403,
    description: 'Your role may not do this, or another doctor wrote it',
    content: fhirJson(forbiddenExample),
  })
  @ApiResponse({
    status: 404,
    description: 'No prescription with this id, or you may not see it',
    content: fhirJson(notFoundExample),
  })
  @ApiResponse({
    status: 409,
    description: 'Someone else changed the prescription first',
    content: fhirJson(conflictExample),
  })
  @Roles('practitioner', 'admin')
  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: medicationRequestSchema }) body: FhirMedicationRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<FhirMedicationRequest> {
    // Same FHIR rule as for Patient: the body id must match the URL.
    if (body.id !== id) {
      throw new BadRequestException(
        `Resource id "${body.id ?? ''}" must match the URL id "${id}"`,
      );
    }
    return this.medicationRequestService.update(id, body, user);
  }
}
