import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import type { Env } from './config/env.schema.js';
import { setupSwagger } from './swagger.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // Run onModuleDestroy hooks (e.g. close the DB connection) on Ctrl+C / SIGTERM.
  app.enableShutdownHooks();

  // ConfigService<Env, true>: "Env" gives typed keys, "true" means the values
  // were validated, so get() never returns undefined.
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  // 3001 by default (see env.schema.ts), because Next.js (apps/web) uses 3000.
  const port = config.get('PORT', { infer: true });

  // Swagger UI at /docs, OpenAPI JSON at /docs-json (see swagger.ts).
  setupSwagger(app);

  await app.listen(port);
}
await bootstrap();
