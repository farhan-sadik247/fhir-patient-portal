import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  type LoginInput,
  type RegisterInput,
  loginSchema,
  registerSchema,
} from './auth.schema.js';
import { type AuthResponse, AuthService } from './auth.service.js';

/** Fake values for Swagger. */
const AUTH_RESPONSE_EXAMPLE: AuthResponse = {
  accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIuLi4ifQ.sig',
  user: {
    id: '0b7e7c1a-2f4d-4c55-9a1e-3d2c1b0a9f8e',
    role: 'patient',
    patientId: '3f2b8c1e-5a7d-4e2f-9b1a-6c4d8e2f1a3b',
  },
};

/**
 * Public account endpoints. Not FHIR: they live under /api, so errors are
 * Nest's usual JSON (not OperationOutcome) and responses are application/json.
 */
@ApiTags('Auth')
@Controller('api/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /** POST /api/auth/register → 201 with a token (logged in straight away). */
  @ApiOperation({
    summary: 'Register a patient',
    description:
      'Creates a FHIR Patient and a patient-role account in one transaction.',
  })
  @ApiBody({
    schema: { type: 'object' },
    examples: {
      patient: {
        value: {
          email: 'ayesha@example.com',
          password: 'a long passphrase here',
          given: 'Ayesha',
          family: 'Rahman',
          gender: 'female',
          birthDate: '1992-03-14',
        } satisfies RegisterInput,
      },
    },
  })
  @ApiResponse({ status: 201, example: AUTH_RESPONSE_EXAMPLE })
  @ApiResponse({ status: 400, description: 'Invalid body' })
  @ApiResponse({ status: 409, description: 'Email already registered' })
  @Post('register')
  register(
    @Body({ schema: registerSchema }) body: RegisterInput,
  ): Promise<AuthResponse> {
    return this.authService.register(body);
  }

  /** POST /api/auth/login → 200 with a token. */
  @ApiOperation({ summary: 'Log in' })
  @ApiBody({
    schema: { type: 'object' },
    examples: {
      login: {
        value: {
          email: 'ayesha@example.com',
          password: 'a long passphrase here',
        } satisfies LoginInput,
      },
    },
  })
  @ApiResponse({ status: 200, example: AUTH_RESPONSE_EXAMPLE })
  @ApiResponse({ status: 401, description: 'Invalid email or password' })
  // @Post answers 201 Created by default. Logging in creates nothing that
  // has a URL, so 200 OK. https://docs.nestjs.com/controllers#status-code
  @HttpCode(HttpStatus.OK)
  @Post('login')
  login(
    @Body({ schema: loginSchema }) body: LoginInput,
  ): Promise<AuthResponse> {
    return this.authService.login(body);
  }
}
