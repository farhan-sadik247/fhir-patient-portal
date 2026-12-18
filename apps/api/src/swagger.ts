import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/** Swagger UI path. Not under /fhir, so FHIR filters/interceptors skip it. */
export const SWAGGER_PATH = 'docs';

/**
 * Serves the OpenAPI document and Swagger UI:
 * - GET /docs       → Swagger UI (HTML)
 * - GET /docs-json  → the OpenAPI document (JSON)
 * https://docs.nestjs.com/openapi/introduction
 *
 * A function (not inline in main.ts) so e2e tests can set up the exact same
 * thing on their test app.
 */
export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('FHIR Patient Portal API')
    .setDescription(
      'FHIR R4 endpoints live under `/fhir` and use `application/fhir+json`; ' +
        'errors there are `OperationOutcome` resources. ' +
        'Other endpoints live under `/api`. ' +
        'Resource shapes: https://hl7.org/fhir/R4/resourcelist.html',
    )
    .setVersion('0.1.0')
    // The "Authorize" button: paste an accessToken from register/login.
    // Used by the routes marked @ApiBearerAuth().
    .addBearerAuth()
    .build();

  // Scans every controller's route decorators (@Get, @Param, @ApiQuery...)
  // and builds the OpenAPI JSON. Interfaces like FhirPatient are invisible
  // here (erased at compile time), hence the hand-written examples.
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup(SWAGGER_PATH, app, document);
}
