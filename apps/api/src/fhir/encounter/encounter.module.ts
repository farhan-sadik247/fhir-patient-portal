import { Module } from '@nestjs/common';
import { AppointmentModule } from '../appointment/appointment.module.js';
import { EncounterController } from './encounter.controller.js';
import { EncounterService } from './encounter.service.js';

/** Feature module for the FHIR Encounter resource (/fhir/Encounter). */
@Module({
  imports: [AppointmentModule], // for AppointmentService
  controllers: [EncounterController],
  providers: [EncounterService],
})
export class EncounterModule {}
