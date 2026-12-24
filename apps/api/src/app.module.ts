import {
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { json } from 'express';
import { AdminModule } from './admin/admin.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { type Env, validateEnv } from './config/env.schema.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { HealthModule } from './health/health.module.js';
import { PatientModule } from './fhir/patient/patient.module.js';
import { PractitionerModule } from './fhir/practitioner/practitioner.module.js';
import { AppointmentModule } from './fhir/appointment/appointment.module.js';
import { EncounterModule } from './fhir/encounter/encounter.module.js';
import { MedicationRequestModule } from './fhir/medication-request/medication-request.module.js';
import { ObservationModule } from './fhir/observation/observation.module.js';
import { RemindersModule } from './reminders/reminders.module.js';
import { SlotsModule } from './slots/slots.module.js';
import { InsightsModule } from './insights/insights.module.js';
import { UploadsModule } from './uploads/uploads.module.js';
import { AuthModule } from './auth/auth.module.js';
import { JwtAuthGuard } from './auth/jwt-auth.guard.js';
import { RolesGuard } from './auth/roles.guard.js';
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
    // Starts every @Cron method together with the app. Not in tests (Vitest
    // sets NODE_ENV to "test"): the e2e tests use the development database,
    // and would mark your own reminders as sent.
    ScheduleModule.forRoot({ cronJobs: process.env.NODE_ENV !== 'test' }),
    // The Redis connection of every queue. Tests get their own prefix (a
    // folder name for keys), so they never see the jobs of the running app.
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        connection: {
          host: config.get('REDIS_HOST', { infer: true }),
          port: config.get('REDIS_PORT', { infer: true }),
        },
        prefix: process.env.NODE_ENV === 'test' ? 'test' : 'portal',
      }),
    }),
    // Global: provides PrismaService to every module.
    PrismaModule,
    // GET /api/health
    HealthModule,
    // /fhir/Patient
    PatientModule,
    // /fhir/Practitioner
    PractitionerModule,
    // /fhir/Appointment
    AppointmentModule,
    // /fhir/Encounter
    EncounterModule,
    // /fhir/MedicationRequest
    MedicationRequestModule,
    // /fhir/Observation
    ObservationModule,
    // Dose and appointment reminders: no routes, a cron job and a queue
    RemindersModule,
    // /api/practitioners/:id/slots
    SlotsModule,
    // /api/uploads: lab reports, read by the FastAPI service
    UploadsModule,
    // /api/insights/trends
    InsightsModule,
    // /api/auth/register, /api/auth/login, /api/auth/me
    AuthModule,
    // /api/admin/practitioners
    AdminModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Global guards. ORDER MATTERS: they run top to bottom, and RolesGuard
    // needs the request.user that JwtAuthGuard sets. Every route needs a token
    // unless it's marked @Public(), so a forgotten label locks a route
    // instead of opening it.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    // Global exception filter: errors on /fhir/... become OperationOutcome,
    // other routes keep Nest's default JSON. Registered as a provider (not with
    // app.useGlobalFilters in main.ts) so e2e tests, which build the app from
    // AppModule, get it too.
    { provide: APP_FILTER, useClass: FhirExceptionFilter },
    // Global interceptor: successful /fhir/... responses get application/fhir+json.
    { provide: APP_INTERCEPTOR, useClass: FhirContentTypeInterceptor },
    // Global pipe: validates any argument declared with a schema, e.g.
    // @Body({ schema: patientSchema }). Arguments without a schema pass
    // through untouched. A failure throws a 400 with one message per problem.
    { provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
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
