import { Module } from '@nestjs/common';
import { ObservationController } from './observation.controller.js';
import { ObservationService } from './observation.service.js';

/** Feature module for FHIR Observation (/fhir/Observation). */
@Module({
  controllers: [ObservationController],
  providers: [ObservationService],
})
export class ObservationModule {}
