import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { validateEnv } from './config/env.schema.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { HealthModule } from './health/health.module.js';

@Module({
  imports: [
    // Loads apps/api/.env, checks it with validateEnv (the app stops if it fails),
    // and makes ConfigService injectable everywhere (isGlobal).
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    // Global: provides PrismaService to every module.
    PrismaModule,
    // GET /api/health
    HealthModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
