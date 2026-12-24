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
  // Signs access tokens (HMAC-SHA256). Anyone who knows it can forge a token
  // for any user, so: long, random, only in .env, never a default.
  JWT_SECRET: z
    .string()
    .min(32, { error: 'must be at least 32 characters (use a random value)' }),
  // Token lifetime: a number plus s, m, h or d ("15m", "1h"). Short on purpose
  // (health data); there are no refresh tokens yet.
  // templateLiteral gives the type `${number}h` | ..., which is what
  // @nestjs/jwt's `expiresIn` accepts (no cast needed). It ignores number
  // checks inside the template, so the regex rejects "0h" and "-1h".
  JWT_EXPIRES_IN: z
    .templateLiteral([z.number(), z.enum(['s', 'm', 'h', 'd'])])
    .refine((value) => /^[1-9]\d*[smhd]$/.test(value), {
      error: 'use a positive whole number plus s, m, h or d, e.g. 1h',
    })
    .default('1h'),
  // The FastAPI service (services/insights) and the secret we share with it.
  INSIGHTS_URL: z.url().default('http://localhost:8000'),
  INSIGHTS_API_KEY: z.string().min(32, {
    error: 'must be the same key as in services/insights/.env',
  }),
  // Where uploaded files are kept. Relative to apps/api.
  UPLOAD_DIR: z.string().min(1).default('./uploads'),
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
