import { Module } from '@nestjs/common';
import { EncounterController } from './encounter.controller.js';
import { EncounterService } from './encounter.service.js';

/** Feature module for the FHIR Encounter resource (/fhir/Encounter). */
@Module({
  controllers: [EncounterController],
  providers: [EncounterService],
})
export class EncounterModule {}
