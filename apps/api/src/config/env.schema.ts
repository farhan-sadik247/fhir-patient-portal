import { z } from 'zod';

/**
 * Every environment variable the API needs, with its type and rules.
 * Add a line here when a new feature needs a new variable, and add the same
 * variable to `.env.example`.
 */
export const envSchema = z.object({
  // Env vars are always strings. `z.coerce.number()` turns "3001" into 3001.
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_HOST: z.string().min(1),
  REDIS_PORT: z.coerce.number().int().positive().default(6379),
  // Public base URL of the FHIR API, used in absolute URLs we send back
  // (Location header, Bundle fullUrl). Behind a proxy it's the public address.
  FHIR_BASE_URL: z.url().default('http://localhost:3001/fhir'),
});

/** The TypeScript type of the validated config, inferred from the schema. */
export type Env = z.infer<typeof envSchema>;

/**
 * Passed to `ConfigModule.forRoot({ validate })`. Nest calls it once at
 * startup with the raw variables (from `.env` and `process.env`).
 * Throwing here stops the app from starting.
 */
export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);

  if (!result.success) {
    throw new Error(
      `Invalid environment variables:\n${z.prettifyError(result.error)}`,
    );
  }

  return result.data;
}
