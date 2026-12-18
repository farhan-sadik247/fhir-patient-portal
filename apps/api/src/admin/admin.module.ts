import { Module } from '@nestjs/common';
import { PractitionerModule } from '../fhir/practitioner/practitioner.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';

/** Admin-only endpoints (/api/admin/...). */
@Module({
  imports: [
    PractitionerModule, // PractitionerService (exported there)
    UsersModule, // UsersService (exported there)
  ],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
