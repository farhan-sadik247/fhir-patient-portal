import {
  ArgumentsHost,
  BadRequestException,
  ConflictException,
  HttpException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { FhirExceptionFilter } from './fhir-exception.filter.js';

// A fake Express response: each method records its call and returns itself,
// so the chain `res.status(...).type(...).json(...)` works like the real one.
function createResponse() {
  const response = {
    status: vi.fn(),
    type: vi.fn(),
    json: vi.fn(),
  };
  response.status.mockReturnValue(response);
  response.type.mockReturnValue(response);
  return response;
}

// A fake ArgumentsHost: only the parts the filter uses.
function createHost(path: string, response: ReturnType<typeof createResponse>) {
  const request = { path, method: 'GET', originalUrl: path };
  return {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;
}

describe('FhirExceptionFilter', () => {
  let filter: FhirExceptionFilter;
  let response: ReturnType<typeof createResponse>;

  beforeEach(() => {
    filter = new FhirExceptionFilter();
    response = createResponse();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('turns a NotFoundException on a FHIR route into a 404 OperationOutcome', () => {
    filter.catch(
      new NotFoundException('Patient/abc not found'),
      createHost('/fhir/Patient/abc', response),
    );

    expect(response.status).toHaveBeenCalledWith(404);
    expect(response.type).toHaveBeenCalledWith('application/fhir+json');
    expect(response.json).toHaveBeenCalledWith({
      resourceType: 'OperationOutcome',
      issue: [
        {
          severity: 'error',
          code: 'not-found',
          diagnostics: 'Patient/abc not found',
        },
      ],
    });
  });

  it('makes one issue per validation message', () => {
    // This is the shape ValidationPipe throws.
    const exception = new BadRequestException({
      message: ['name is required', 'gender must be a valid code'],
      error: 'Bad Request',
      statusCode: 400,
    });

    filter.catch(exception, createHost('/fhir/Patient', response));

    expect(response.status).toHaveBeenCalledWith(400);
    const outcome = response.json.mock.calls[0][0];
    expect(outcome.issue).toEqual([
      { severity: 'error', code: 'invalid', diagnostics: 'name is required' },
      {
        severity: 'error',
        code: 'invalid',
        diagnostics: 'gender must be a valid code',
      },
    ]);
  });

  it('uses the plain string when an HttpException is thrown with one', () => {
    filter.catch(
      new HttpException('Slot already booked', 409),
      createHost('/fhir/Appointment', response),
    );

    expect(response.status).toHaveBeenCalledWith(409);
    expect(response.json.mock.calls[0][0].issue[0]).toEqual({
      severity: 'error',
      code: 'conflict',
      diagnostics: 'Slot already booked',
    });
  });

  it('hides the details of an unexpected error and logs them instead', () => {
    const logError = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    filter.catch(
      new Error('relation "patient" does not exist'),
      createHost('/fhir/Patient', response),
    );

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json.mock.calls[0][0].issue[0]).toEqual({
      severity: 'error',
      code: 'exception',
      diagnostics: 'Internal server error',
    });
    // The real message goes to the log (stack trace), never to the client.
    expect(logError).toHaveBeenCalledOnce();
    expect(JSON.stringify(response.json.mock.calls[0][0])).not.toContain(
      'relation',
    );
  });

  it('does not log expected HTTP errors such as a 409', () => {
    const logError = vi.spyOn(Logger.prototype, 'error');

    filter.catch(
      new ConflictException(),
      createHost('/fhir/Appointment', response),
    );

    expect(logError).not.toHaveBeenCalled();
  });

  it.each(['/api/health', '/', '/fhirfoo'])(
    'hands errors on the non-FHIR path %s to Nest’s default filter',
    (path) => {
      const defaultCatch = vi
        .spyOn(BaseExceptionFilter.prototype, 'catch')
        .mockImplementation(() => undefined);
      const exception = new NotFoundException();
      const host = createHost(path, response);

      filter.catch(exception, host);

      expect(defaultCatch).toHaveBeenCalledWith(exception, host);
      expect(response.json).not.toHaveBeenCalled();
    },
  );
});
