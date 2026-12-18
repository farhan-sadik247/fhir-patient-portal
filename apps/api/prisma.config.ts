// Settings for the Prisma CLI (`prisma migrate`, `prisma generate`, `prisma studio`).
// The running NestJS app does NOT read this file; it gets DATABASE_URL from ConfigService.
// Docs: https://www.prisma.io/docs/orm/reference/prisma-config-reference
import 'dotenv/config'; // the CLI doesn't load .env by itself
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // What `prisma db seed` (our `npm run seed`) runs. tsx runs TypeScript directly.
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // env() throws a clear error if DATABASE_URL is missing.
    url: env('DATABASE_URL'),
  },
});
