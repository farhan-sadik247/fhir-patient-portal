import { validateEnv } from './env.schema.js';

describe('validateEnv', () => {
  const validEnv = {
    PORT: '3001',
    DATABASE_URL: 'postgresql://portal:portal@localhost:5432/portal',
    REDIS_HOST: 'localhost',
    REDIS_PORT: '6379',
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
});
