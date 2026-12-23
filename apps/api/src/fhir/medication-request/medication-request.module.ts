import { Module } from '@nestjs/common';
import { MedicationRequestController } from './medication-request.controller.js';
import { MedicationRequestService } from './medication-request.service.js';

/** Feature module for FHIR MedicationRequest (/fhir/MedicationRequest). */
@Module({
  controllers: [MedicationRequestController],
  providers: [MedicationRequestService],
})
export class MedicationRequestModule {}
