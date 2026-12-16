import {
  CallHandler,
  ExecutionContext,
  NotFoundException,
} from '@nestjs/common';
import { firstValueFrom, of, throwError } from 'rxjs';
import {
  FHIR_JSON,
  FhirContentTypeInterceptor,
} from './fhir-content-type.interceptor.js';

// A fake ExecutionContext: only switchToHttp().getRequest()/getResponse().
function createContext(path: string) {
  const response = { type: vi.fn() };
  const context = {
    switchToHttp: () => ({
      getRequest: () => ({ path }),
      getResponse: () => response,
    }),
  } as unknown as ExecutionContext;
  return { context, response };
}

// A fake CallHandler: handle() stands in for "run the route handler".
function handlerReturning(value: unknown): CallHandler {
  return { handle: () => of(value) };
}

describe('FhirContentTypeInterceptor', () => {
  const interceptor = new FhirContentTypeInterceptor();
  const patient = { resourceType: 'Patient', id: 'abc' };

  it('sets application/fhir+json on a FHIR route and leaves the body alone', async () => {
    const { context, response } = createContext('/fhir/Patient/abc');

    const result = await firstValueFrom(
      interceptor.intercept(context, handlerReturning(patient)),
    );

    expect(result).toBe(patient); // same object, untouched
    expect(response.type).toHaveBeenCalledWith(FHIR_JSON);
  });

  it('does not touch the response on a non-FHIR route', async () => {
    const { context, response } = createContext('/api/health');

    await firstValueFrom(
      interceptor.intercept(context, handlerReturning({ status: 'ok' })),
    );

    expect(response.type).not.toHaveBeenCalled();
  });

  it('does not run its "after" step when the handler throws', async () => {
    const { context, response } = createContext('/fhir/Patient/missing');
    const failing: CallHandler = {
      handle: () => throwError(() => new NotFoundException()),
    };

    await expect(
      firstValueFrom(interceptor.intercept(context, failing)),
    ).rejects.toBeInstanceOf(NotFoundException);
    // The error goes on to FhirExceptionFilter, which sets the header itself.
    expect(response.type).not.toHaveBeenCalled();
  });

  it('does nothing until the result Observable is subscribed to', () => {
    const { context, response } = createContext('/fhir/Patient/abc');

    // No firstValueFrom/subscribe: like an Angular HTTP call nobody subscribes to.
    interceptor.intercept(context, handlerReturning(patient));

    expect(response.type).not.toHaveBeenCalled();
  });
});
