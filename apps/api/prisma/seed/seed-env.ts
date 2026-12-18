import { z } from 'zod';
import { newPassword } from '../../src/auth/auth.schema.js';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/**
 * The variables the seed needs. Separate from the API's envSchema, because
 * the running API has no use for the seed password.
 */
const seedEnvSchema = z.object({
  NODE_ENV: z.string().optional(),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // Every fake user gets this password. Same rules as a real one.
  SEED_PASSWORD: newPassword,
});
export type SeedEnv = z.infer<typeof seedEnvSchema>;

/**
 * Checks the variables and refuses to run anywhere but a local dev database:
 * fake users with a shared password, one of them an admin, would be an open
 * door on a real server.
 *
 * Two checks, because NODE_ENV is easy to forget, and the database host
 * shows where the rows would really go.
 */
export function readSeedEnv(env: Record<string, string | undefined>): SeedEnv {
  const result = seedEnvSchema.safeParse(env);
  if (!result.success) {
    throw new Error(
      `Cannot seed, check apps/api/.env:\n${z.prettifyError(result.error)}`,
    );
  }

  if (result.data.NODE_ENV === 'production') {
    throw new Error('Refusing to seed: NODE_ENV is "production".');
  }
  const { hostname } = new URL(result.data.DATABASE_URL);
  if (!LOCAL_HOSTS.includes(hostname)) {
    // The host only: the full URL contains the database password.
    throw new Error(
      `Refusing to seed: the database host is "${hostname}", not localhost.`,
    );
  }
  return result.data;
}
