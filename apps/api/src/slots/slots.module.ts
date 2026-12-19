import { Module } from '@nestjs/common';
import { PractitionerModule } from '../fhir/practitioner/practitioner.module.js';
import { SlotsController } from './slots.controller.js';
import { SlotsService } from './slots.service.js';

/** GET /api/practitioners/:id/slots */
@Module({
  imports: [PractitionerModule], // for PractitionerService
  controllers: [SlotsController],
  providers: [SlotsService],
})
export class SlotsModule {}
