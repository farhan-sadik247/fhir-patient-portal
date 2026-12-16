import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { Request, Response } from 'express';
import { FHIR_JSON } from './fhir-content-type.interceptor.js';
import { isFhirPath } from './fhir-path.js';
import { buildOperationOutcome } from './operation-outcome.js';

/**
 * Turns every error on a `/fhir/...` route into a FHIR OperationOutcome.
 * Everything else (e.g. `/api/health`) is passed to Nest's default filter,
 * so non-FHIR routes keep Nest's normal JSON errors.
 *
 * Registered once, globally, in AppModule (APP_FILTER). Being global means it
 * also catches errors that happen before any FHIR controller runs, such as
 * an unknown route (`GET /fhir/Nope`) or, later, a failed auth guard.
 *
 * https://docs.nestjs.com/exception-filters
 */
@Catch() // no argument = catch everything, not only HttpException
export class FhirExceptionFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(FhirExceptionFilter.name);

  override catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();

    if (!isFhirPath(request.path)) {
      // Not ours: let Nest build its usual { statusCode, message } response.
      super.catch(exception, host);
      return;
    }

    const { status, messages } = describeException(exception);

    if (!(exception instanceof HttpException)) {
      // A bug or a crash (e.g. Prisma). Log the details for us; the client
      // only gets a generic message, because the real one may contain SQL
      // or patient data.
      this.logger.error(
        `${request.method} ${request.originalUrl} failed`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    http
      .getResponse<Response>()
      .status(status)
      // Set here, not by FhirContentTypeInterceptor: interceptors don't run
      // their "after" part when an error is thrown.
      .type(FHIR_JSON)
      .json(buildOperationOutcome(status, messages));
  }
}

/** Gets the HTTP status and the human-readable messages out of any thrown value. */
function describeException(exception: unknown): {
  status: number;
  messages: string[];
} {
  if (!(exception instanceof HttpException)) {
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      messages: ['Internal server error'],
    };
  }

  const status = exception.getStatus();
  const body = exception.getResponse(); // string, or an object such as { message, error, statusCode }

  if (typeof body === 'string') {
    return { status, messages: [body] };
  }

  // ValidationPipe puts an array here (one message per invalid field).
  const message = (body as { message?: unknown }).message;
  if (Array.isArray(message)) {
    return { status, messages: message.map(String) };
  }
  if (typeof message === 'string') {
    return { status, messages: [message] };
  }
  return { status, messages: [exception.message] };
}
