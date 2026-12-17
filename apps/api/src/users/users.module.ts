import { Module } from '@nestjs/common';
import { UsersService } from './users.service.js';

/**
 * Login accounts. No controller: nothing here is reachable over HTTP.
 * AuthModule (next step) imports this module to register and log users in,
 * which is why UsersService is exported.
 */
@Module({
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
