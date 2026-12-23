import { Module } from '@nestjs/common';
import { RemindersModule } from '../../reminders/reminders.module.js';
import { MedicationRequestController } from './medication-request.controller.js';
import { MedicationRequestService } from './medication-request.service.js';

/** Feature module for FHIR MedicationRequest (/fhir/MedicationRequest). */
@Module({
  imports: [RemindersModule], // for RemindersService
  controllers: [MedicationRequestController],
  providers: [MedicationRequestService],
})
export class MedicationRequestModule {}
