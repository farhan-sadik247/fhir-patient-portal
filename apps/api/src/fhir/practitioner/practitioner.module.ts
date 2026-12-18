import { Module } from '@nestjs/common';
import { PractitionerController } from './practitioner.controller.js';
import { PractitionerService } from './practitioner.service.js';

/** Feature module for the FHIR Practitioner resource (/fhir/Practitioner). */
@Module({
  controllers: [PractitionerController],
  providers: [PractitionerService],
})
export class PractitionerModule {}
