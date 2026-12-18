import { readSeedEnv } from './seed-env.js';

const valid = {
  DATABASE_URL: 'postgresql://portal:db-secret@localhost:5432/portal',
  SEED_PASSWORD: 'a long dev passphrase',
};

describe('readSeedEnv', () => {
  it('accepts a local database', () => {
    expect(readSeedEnv(valid)).toEqual(valid);
  });

  it('refuses when NODE_ENV is production', () => {
    expect(() => readSeedEnv({ ...valid, NODE_ENV: 'production' })).toThrow(
      'Refusing to seed',
    );
  });

  it('refuses a remote database, without printing its password', () => {
    const env = {
      ...valid,
      DATABASE_URL: 'postgresql://portal:db-secret@db.example.com:5432/portal',
    };

    expect(() => readSeedEnv(env)).toThrow('"db.example.com", not localhost');
    expect(() => readSeedEnv(env)).not.toThrow('db-secret');
  });

  it.each([undefined, 'too short'])('rejects SEED_PASSWORD %j', (password) => {
    expect(() => readSeedEnv({ ...valid, SEED_PASSWORD: password })).toThrow(
      'SEED_PASSWORD',
    );
  });
});
