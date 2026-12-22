import { Module } from '@nestjs/common';
import { AppointmentController } from './appointment.controller.js';
import { AppointmentService } from './appointment.service.js';

/** Feature module for the FHIR Appointment resource (/fhir/Appointment). */
@Module({
  controllers: [AppointmentController],
  providers: [AppointmentService],
  // EncounterService marks an appointment fulfilled when the visit is finished.
  exports: [AppointmentService],
})
export class AppointmentModule {}
