import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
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
  Practitioner as FhirPractitioner,
} from '@medplum/fhirtypes';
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
import { parsePractitionerSearch } from './practitioner-search.js';
import {
  badRequestExample,
  notFoundExample,
  practitionerBundleExample,
  practitionerExample,
  practitionerUpdateExample,
} from './practitioner.examples.js';
import { practitionerSchema } from './practitioner.schema.js';
import { PractitionerService } from './practitioner.service.js';

/**
 * FHIR REST endpoints for Practitioner: read, search, update.
 * https://hl7.org/fhir/R4/practitioner.html
 *
 * No POST: practitioners are created together with their login account, by
 * POST /api/admin/practitioners (AdminController).
 */
@ApiTags('Practitioner')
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
@Controller('fhir/Practitioner')
export class PractitionerController {
  private readonly baseUrl: string;

  constructor(
    private readonly practitionerService: PractitionerService,
    config: ConfigService<Env, true>,
  ) {
    this.baseUrl = config
      .get('FHIR_BASE_URL', { infer: true })
      .replace(/\/$/, '');
  }

  /** GET /fhir/Practitioner?name=kar&active=true → searchset Bundle. */
  @ApiOperation({
    summary: 'Search practitioners',
    description:
      'Returns a `searchset` Bundle. Unknown parameters are ignored. ' +
      'https://hl7.org/fhir/R4/search.html',
  })
  @ApiQuery({
    name: '_id',
    required: false,
    description: 'Practitioner id (UUID)',
  })
  @ApiQuery({
    name: 'name',
    required: false,
    description:
      'Family or given name. Default: starts a word, case-insensitive. ' +
      'Modifiers: `name:contains`, `name:exact`.',
    example: 'kar',
  })
  @ApiQuery({
    name: 'active',
    required: false,
    description: '`true` or `false`. Left out: both.',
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
    content: fhirJson(practitionerBundleExample),
  })
  @Roles('patient', 'practitioner', 'admin')
  @Get()
  async search(
    @Query() query: Record<string, unknown>,
  ): Promise<Bundle<FhirPractitioner>> {
    const search = parsePractitionerSearch(query);
    const { total, practitioners } =
      await this.practitionerService.search(search);
    const links = buildSearchLinks({
      baseUrl: this.baseUrl,
      resourceType: 'Practitioner',
      applied: search.applied,
      count: search.count,
      offset: search.offset,
      total,
    });
    return buildBundle(practitioners, {
      baseUrl: this.baseUrl,
      total,
      ...links,
    });
  }

  /** GET /fhir/Practitioner/:id → 200, 400 (not a UUID) or 404. */
  @ApiOperation({ summary: 'Read a practitioner' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, content: fhirJson(practitionerExample) })
  @ApiResponse({
    status: 404,
    description: 'No practitioner with this id',
    content: fhirJson(notFoundExample),
  })
  @Roles('patient', 'practitioner', 'admin')
  @Get(':id')
  findById(@Param('id', ParseUUIDPipe) id: string): Promise<FhirPractitioner> {
    return this.practitionerService.findById(id);
  }

  /** PUT /fhir/Practitioner/:id → 200 with the new version, 400, 403 or 404. */
  @ApiOperation({
    summary: 'Update (replace) a practitioner',
    description:
      'Full replace, by the practitioner themself or an admin. ' +
      'The body `id` must match the URL.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({
    schema: { type: 'object' },
    examples: { practitioner: { value: practitionerUpdateExample } },
  })
  @ApiResponse({
    status: 200,
    description: 'The new version',
    content: fhirJson(practitionerExample),
  })
  @ApiResponse({
    status: 403,
    description: 'Your role may not do this, or it is not your record',
    content: fhirJson(forbiddenExample),
  })
  @ApiResponse({
    status: 404,
    description: 'No practitioner with this id',
    content: fhirJson(notFoundExample),
  })
  @Roles('practitioner', 'admin')
  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: practitionerSchema }) body: FhirPractitioner,
    @CurrentUser() user: AuthUser,
  ): Promise<FhirPractitioner> {
    // FHIR rule: the body id must match the URL (see PatientController).
    if (body.id !== id) {
      throw new BadRequestException(
        `Resource id "${body.id ?? ''}" must match the URL id "${id}"`,
      );
    }
    return this.practitionerService.update(id, body, user);
  }
}
