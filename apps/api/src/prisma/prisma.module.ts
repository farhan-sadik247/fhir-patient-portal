import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

/**
 * @Global(): once AppModule imports this module, every other module can inject
 * PrismaService without adding PrismaModule to its own `imports`.
 * Same idea as `isGlobal: true` on ConfigModule.
 */
@Global()
@Module({
  providers: [PrismaService],
  // exports: which providers other modules may inject. Without this line,
  // PrismaService would be private to PrismaModule, even with @Global().
  exports: [PrismaService],
})
export class PrismaModule {}
