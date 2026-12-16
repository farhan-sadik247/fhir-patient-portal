import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Response, Request } from 'express';
import { Observable, tap } from 'rxjs';
import { isFhirPath } from './fhir-path.js';

/** The FHIR JSON media type. https://hl7.org/fhir/R4/http.html#mime-type */
export const FHIR_JSON = 'application/fhir+json';

/**
 * Sets `Content-Type: application/fhir+json` on successful `/fhir/...` responses.
 * Other routes (e.g. `/api/health`) keep `application/json`.
 *
 * Errors never reach the `tap` below (an error skips it), so
 * FhirExceptionFilter sets the header for error responses itself.
 *
 * Registered once, globally, in AppModule (APP_INTERCEPTOR).
 * https://docs.nestjs.com/interceptors
 */
@Injectable()
export class FhirContentTypeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();

    if (!isFhirPath(http.getRequest<Request>().path)) {
      return next.handle(); // not a FHIR route: change nothing
    }

    // BEFORE: everything above runs before the route handler.
    // next.handle() runs the handler and gives its result as an Observable.
    return next.handle().pipe(
      // AFTER: runs when the handler has produced its result, just before
      // Nest sends it. Express's res.json() keeps a Content-Type that is
      // already set, so ours wins over the default application/json.
      tap(() => {
        http.getResponse<Response>().type(FHIR_JSON);
      }),
    );
  }
}
