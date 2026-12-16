import {
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { json } from 'express';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { validateEnv } from './config/env.schema.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { HealthModule } from './health/health.module.js';
import { PatientModule } from './fhir/patient/patient.module.js';
import { FhirExceptionFilter } from './fhir/common/fhir-exception.filter.js';
import {
  FHIR_JSON,
  FhirContentTypeInterceptor,
} from './fhir/common/fhir-content-type.interceptor.js';

@Module({
  imports: [
    // Loads apps/api/.env, checks it with validateEnv (the app stops if it fails),
    // and makes ConfigService injectable everywhere (isGlobal).
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    // Global: provides PrismaService to every module.
    PrismaModule,
    // GET /api/health
    HealthModule,
    // /fhir/Patient
    PatientModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Global exception filter: errors on /fhir/... become OperationOutcome,
    // other routes keep Nest's default JSON. Registered as a provider (not with
    // app.useGlobalFilters in main.ts) so e2e tests, which build the app from
    // AppModule, get it too.
    { provide: APP_FILTER, useClass: FhirExceptionFilter },
    // Global interceptor: successful /fhir/... responses get application/fhir+json.
    { provide: APP_INTERCEPTOR, useClass: FhirContentTypeInterceptor },
  ],
})
export class AppModule implements NestModule {
  /**
   * Middleware: runs on the raw request before guards, pipes and handlers.
   *
   * Express's JSON parser (set up by Nest) only reads `application/json`.
   * FHIR clients send `application/fhir+json`; without this, @Body() would be
   * undefined for them. Same parser, other content type, only under /fhir.
   * Registered here (not in main.ts) so e2e tests get it too.
   */
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(json({ type: FHIR_JSON }))
      .forRoutes({ path: 'fhir/*path', method: RequestMethod.ALL });
  }
}
