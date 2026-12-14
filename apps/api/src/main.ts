import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // 3001, because the Next.js frontend (apps/web) uses 3000.
  await app.listen(process.env.PORT ?? 3001);
}
await bootstrap();
