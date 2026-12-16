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
import type { Bundle, Patient as FhirPatient } from '@medplum/fhirtypes';
import type { Response } from 'express';
import type { Env } from '../../config/env.schema.js';
import { buildBundle } from '../common/bundle.js';
import { buildSearchLinks } from '../common/search-links.js';
import { parsePatientSearch } from './patient-search.js';
import { PatientService } from './patient.service.js';

/**
 * FHIR REST endpoints for Patient: create, read, update, search.
 * https://hl7.org/fhir/R4/http.html
 *
 * Thin on purpose: read the request, call PatientService, shape the HTTP
 * response. FHIR rules about the data live in the service; errors become
 * OperationOutcome in the global FhirExceptionFilter.
 */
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
  @Post()
  async create(
    @Body() body: unknown,
    // passthrough: we only set a header; Nest still sends the returned value.
    @Res({ passthrough: true }) res: Response,
  ): Promise<FhirPatient> {
    const patient = await this.patientService.create(assertPatient(body));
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
  @Get()
  async search(
    @Query() query: Record<string, unknown>,
  ): Promise<Bundle<FhirPatient>> {
    const search = parsePatientSearch(query);
    const { total, patients } = await this.patientService.search(search);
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
  @Get(':id')
  findById(
    // The pipe runs before this method. "xyz" → 400 BadRequestException,
    // so a malformed id never reaches Postgres (it used to be a 500, P2007).
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<FhirPatient> {
    return this.patientService.findById(id);
  }

  /** PUT /fhir/Patient/:id → 200 with the new version, 400 or 404. */
  @Put(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ): Promise<FhirPatient> {
    const patient = assertPatient(body);
    // FHIR rule: the body must carry the id, and it must match the URL.
    // https://hl7.org/fhir/R4/http.html#update
    if (patient.id !== id) {
      throw new BadRequestException(
        `Resource id "${patient.id ?? ''}" must match the URL id "${id}"`,
      );
    }
    return this.patientService.update(id, patient);
  }
}

/**
 * The smallest check that the body is a Patient at all.
 * Full validation (required fields, gender codes, dates) comes with DTOs
 * and ValidationPipe in a later step.
 */
function assertPatient(body: unknown): FhirPatient {
  const resourceType = (body as { resourceType?: unknown } | undefined)
    ?.resourceType;
  if (resourceType !== 'Patient') {
    throw new BadRequestException(
      'Body must be a FHIR resource with resourceType "Patient"',
    );
  }
  return body as FhirPatient;
}
