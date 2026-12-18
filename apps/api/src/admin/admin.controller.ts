import { Body, Controller, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator.js';
import {
  type CreatePractitionerInput,
  createPractitionerSchema,
} from './admin.schema.js';
import { AdminService, type PractitionerAccount } from './admin.service.js';

/**
 * Admin-only endpoints. Not FHIR, so they live under /api and errors are
 * Nest's usual JSON.
 *
 * @Roles() is on the CLASS: every route added here is admin-only
 * automatically, even if someone forgets about it.
 */
@ApiTags('Admin')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'Missing or invalid token' })
@ApiResponse({ status: 403, description: 'Not an admin' })
@Roles('admin')
@Controller('api/admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  /** POST /api/admin/practitioners → 201 with the new account. */
  @ApiOperation({
    summary: 'Create a practitioner account',
    description:
      'Creates a FHIR Practitioner and a practitioner-role account in one ' +
      'transaction. The admin chooses the first password.',
  })
  @ApiBody({
    schema: { type: 'object' },
    examples: {
      practitioner: {
        value: {
          email: 'dr.nusrat@example.com',
          password: 'a long first passphrase',
          given: 'Nusrat',
          family: 'Karim',
          prefix: 'Dr.',
          qualification: 'MBBS, FCPS (Medicine)',
        } satisfies CreatePractitionerInput,
      },
    },
  })
  @ApiResponse({
    status: 201,
    example: {
      id: '0b7e7c1a-2f4d-4c55-9a1e-3d2c1b0a9f8e',
      email: 'dr.nusrat@example.com',
      role: 'practitioner',
      practitionerId: '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
    } satisfies PractitionerAccount,
  })
  @ApiResponse({ status: 400, description: 'Invalid body' })
  @ApiResponse({ status: 409, description: 'Email already registered' })
  @Post('practitioners')
  createPractitioner(
    @Body({ schema: createPractitionerSchema }) body: CreatePractitionerInput,
  ): Promise<PractitionerAccount> {
    return this.adminService.createPractitioner(body);
  }
}
