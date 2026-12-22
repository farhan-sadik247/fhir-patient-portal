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
import type { Bundle, Patient as FhirPatient } from '@medplum/fhirtypes';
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
import { parsePatientSearch } from './patient-search.js';
import { patientSchema } from './patient.schema.js';
import {
  badRequestExample,
  notFoundExample,
  patientBundleExample,
  patientCreateExample,
  patientExample,
  patientUpdateExample,
} from './patient.examples.js';
import { PatientService } from './patient.service.js';

/**
 * FHIR REST endpoints for Patient: create, read, update, search.
 * https://hl7.org/fhir/R4/http.html
 *
 * Thin on purpose: read the request, call PatientService, shape the HTTP
 * response. FHIR rules about the data live in the service; errors become
 * OperationOutcome in the global FhirExceptionFilter.
 *
 * @Roles() says who may call each route (docs/API_SPEC.md); the global
 * RolesGuard enforces it. WHOSE record it is, is checked in PatientService,
 * which is why read and update pass the logged-in user along.
 *
 * The @Api* decorators only describe the endpoints for Swagger (/docs);
 * they change nothing at runtime. https://docs.nestjs.com/openapi/operations
 */
@ApiTags('Patient')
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
@ApiResponse({
  status: 403,
  description: 'Your role may not do this, or it is not your record',
  content: fhirJson(forbiddenExample),
})
@Controller('fhir/Patient')
export class PatientController {
  private readonly baseUrl: string;

  constructor(
    private readonly patientService: PatientService,
    config: ConfigService<Env, true>,
  ) {
    // Read once, here, not on every request. Trailing slash tolerated.
    this.baseUrl = config
      .get('FHIR_BASE_URL', { infer: true })
      .replace(/\/$/, '');
  }

  /**
   * POST /fhir/Patient → 201 Created (Nest's default for @Post).
   * FHIR wants a Location header pointing at the new version:
   * [base]/Patient/[id]/_history/[vid]
   */
  @ApiOperation({
    summary: 'Create a patient',
    description:
      'Required: `name` (family or given), `gender`, `birthDate`. ' +
      'The server assigns `id` and `meta`; any client-sent `id`/`meta` is ignored.',
  })
  // FHIR types are interfaces (no runtime shape), so: "some object" + example.
  @ApiBody({
    schema: { type: 'object' },
    examples: { patient: { value: patientCreateExample } },
  })
  @ApiResponse({
    status: 201,
    description: 'Created. `Location` header: `[base]/Patient/[id]/_history/1`',
    content: fhirJson(patientExample),
  })
  @Roles('admin') // patients are created through /api/auth/register
  @Post()
  async create(
    // { schema }: the global StandardSchemaValidationPipe checks the body
    // against patientSchema before this method runs (400 if it fails).
    @Body({ schema: patientSchema }) body: FhirPatient,
    // passthrough: we only set a header; Nest still sends the returned value.
    @Res({ passthrough: true }) res: Response,
  ): Promise<FhirPatient> {
    const patient = await this.patientService.create(body);
    res.setHeader(
      'Location',
      `${this.baseUrl}/Patient/${patient.id}/_history/${patient.meta?.versionId}`,
    );
    return patient;
  }

  /**
   * GET /fhir/Patient?family=kh&birthdate=ge1990&_count=10 → searchset Bundle.
   * https://hl7.org/fhir/R4/search.html
   *
   * @Query() with no name = the whole parsed query string (Express's
   * req.query). It's typed `Record<string, unknown>` because it's raw client
   * input; parsePatientSearch turns it into a checked PatientSearch or a 400.
   */
  @ApiOperation({
    summary: 'Search patients',
    description:
      'Returns a `searchset` Bundle. Repeat a parameter for AND ' +
      '(`given=a&given=b`), use commas for OR (`gender=male,female`). ' +
      'Unknown parameters are ignored. https://hl7.org/fhir/R4/search.html',
  })
  @ApiQuery({ name: '_id', required: false, description: 'Patient id (UUID)' })
  @ApiQuery({
    name: 'name',
    required: false,
    description:
      'Family or given name. Default: starts a word, case-insensitive. ' +
      'Modifiers: `name:contains`, `name:exact`.',
    example: 'ray',
  })
  @ApiQuery({
    name: 'family',
    required: false,
    description: 'Family name. Same modifiers as `name`.',
  })
  @ApiQuery({
    name: 'given',
    required: false,
    description: 'Given name. Same modifiers as `name`.',
  })
  @ApiQuery({
    name: 'birthdate',
    required: false,
    description:
      '`YYYY`, `YYYY-MM` or `YYYY-MM-DD`, optional prefix `eq`, `gt`, `lt`, `ge`, `le`.',
    example: 'ge1990',
  })
  @ApiQuery({
    name: 'gender',
    required: false,
    description: '`male`, `female`, `other` or `unknown`',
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
    content: fhirJson(patientBundleExample),
  })
  @Roles('practitioner', 'admin')
  @Get()
  async search(
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser,
  ): Promise<Bundle<FhirPatient>> {
    const search = parsePatientSearch(query);
    const { total, patients } = await this.patientService.search(search, user);
    const links = buildSearchLinks({
      baseUrl: this.baseUrl,
      resourceType: 'Patient',
      applied: search.applied,
      count: search.count,
      offset: search.offset,
      total,
    });
    return buildBundle(patients, { baseUrl: this.baseUrl, total, ...links });
  }

  /** GET /fhir/Patient/:id → 200, 400 (not a UUID) or 404. */
  @ApiOperation({ summary: 'Read a patient' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, content: fhirJson(patientExample) })
  @ApiResponse({
    status: 404,
    description: 'No patient with this id, or not one of your patients',
    content: fhirJson(notFoundExample),
  })
  @Roles('patient', 'practitioner', 'admin')
  @Get(':id')
  findById(
    // The pipe runs before this method. "xyz" → 400 BadRequestException,
    // so a malformed id never reaches Postgres (it used to be a 500, P2007).
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<FhirPatient> {
    return this.patientService.findById(id, user);
  }

  /** PUT /fhir/Patient/:id → 200 with the new version, 400 or 404. */
  @ApiOperation({
    summary: 'Update (replace) a patient',
    description:
      'Full replace. The body `id` must match the URL. `meta.versionId` goes up by 1.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({
    schema: { type: 'object' },
    examples: { patient: { value: patientUpdateExample } },
  })
  @ApiResponse({
    status: 200,
    description: 'The new version',
    content: fhirJson({
      ...patientUpdateExample,
      meta: { versionId: '2', lastUpdated: '2026-12-17T10:05:00.000Z' },
    }),
  })
  @ApiResponse({
    status: 404,
    description: 'No patient with this id',
    content: fhirJson(notFoundExample),
  })
  @Roles('patient', 'admin')
  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: patientSchema }) body: FhirPatient,
    @CurrentUser() user: AuthUser,
  ): Promise<FhirPatient> {
    // FHIR rule: the body must carry the id, and it must match the URL.
    // https://hl7.org/fhir/R4/http.html#update
    // A schema can't check this: it needs the URL too.
    if (body.id !== id) {
      throw new BadRequestException(
        `Resource id "${body.id ?? ''}" must match the URL id "${id}"`,
      );
    }
    return this.patientService.update(id, body, user);
  }
}
