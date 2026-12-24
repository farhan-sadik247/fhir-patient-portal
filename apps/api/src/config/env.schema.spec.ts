import { validateEnv } from './env.schema.js';

describe('validateEnv', () => {
  const validEnv = {
    PORT: '3001',
    DATABASE_URL: 'postgresql://portal:portal@localhost:5432/portal',
    REDIS_HOST: 'localhost',
    REDIS_PORT: '6379',
    JWT_SECRET: 'a'.repeat(32),
    INSIGHTS_API_KEY: 'b'.repeat(32),
  };

  it('accepts a valid env and turns number strings into numbers', () => {
    const env = validateEnv(validEnv);

    expect(env.PORT).toBe(3001);
    expect(env.REDIS_PORT).toBe(6379);
    expect(env.DATABASE_URL).toBe(validEnv.DATABASE_URL);
  });

  it('uses default ports when PORT and REDIS_PORT are missing', () => {
    const { PORT: _port, REDIS_PORT: _redisPort, ...rest } = validEnv;

    const env = validateEnv(rest);

    expect(env.PORT).toBe(3001);
    expect(env.REDIS_PORT).toBe(6379);
  });

  it('throws when DATABASE_URL is missing', () => {
    const { DATABASE_URL: _url, ...rest } = validEnv;

    expect(() => validateEnv(rest)).toThrow(/DATABASE_URL/);
  });

  it('throws when DATABASE_URL is not a postgres URL', () => {
    expect(() =>
      validateEnv({ ...validEnv, DATABASE_URL: 'mysql://localhost/db' }),
    ).toThrow(/DATABASE_URL/);
  });

  it('throws when PORT is not a number', () => {
    expect(() => validateEnv({ ...validEnv, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('throws when JWT_SECRET is missing or too short (no default for secrets)', () => {
    const { JWT_SECRET: _secret, ...rest } = validEnv;

    expect(() => validateEnv(rest)).toThrow(/JWT_SECRET/);
    expect(() => validateEnv({ ...validEnv, JWT_SECRET: 'short' })).toThrow(
      /JWT_SECRET/,
    );
  });

  it('throws when INSIGHTS_API_KEY is missing', () => {
    const { INSIGHTS_API_KEY: _key, ...rest } = validEnv;

    expect(() => validateEnv(rest)).toThrow(/INSIGHTS_API_KEY/);
  });

  it('defaults JWT_EXPIRES_IN to 1h and rejects other formats', () => {
    expect(validateEnv(validEnv).JWT_EXPIRES_IN).toBe('1h');
    expect(
      validateEnv({ ...validEnv, JWT_EXPIRES_IN: '15m' }).JWT_EXPIRES_IN,
    ).toBe('15m');
    for (const bad of ['1 hour', '1.5h', '0h', '-1h', '1H']) {
      expect(() => validateEnv({ ...validEnv, JWT_EXPIRES_IN: bad })).toThrow(
        /JWT_EXPIRES_IN/,
      );
    }
  });
});
