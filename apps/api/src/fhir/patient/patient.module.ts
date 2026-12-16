import { Module } from '@nestjs/common';
import { PatientController } from './patient.controller.js';
import { PatientService } from './patient.service.js';

/**
 * Feature module for the FHIR Patient resource (/fhir/Patient routes).
 *
 * `exports`: other modules that import PatientModule can inject PatientService
 * (Auth will need it in Phase 2 to create a Patient on register).
 */
@Module({
  controllers: [PatientController],
  providers: [PatientService],
  exports: [PatientService],
})
export class PatientModule {}
