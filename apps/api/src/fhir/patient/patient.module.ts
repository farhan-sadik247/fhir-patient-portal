import { Module } from '@nestjs/common';
import { PatientService } from './patient.service.js';

/**
 * Feature module for the FHIR Patient resource.
 * The controller (routes under /fhir/Patient) joins in the next step.
 *
 * `exports`: other modules that import PatientModule can inject PatientService
 * (Auth will need it in Phase 2 to create a Patient on register).
 */
@Module({
  providers: [PatientService],
  exports: [PatientService],
})
export class PatientModule {}
