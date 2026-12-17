import { hashPassword, verifyPassword } from './password.js';

// Real argon2 (no fakes): each hash takes about 0.1 s, fine for a few tests.
describe('password hashing', () => {
  it('produces an argon2id hash string, not the password', async () => {
    const stored = await hashPassword('correct horse battery staple');

    expect(stored).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$/);
    expect(stored).not.toContain('correct horse');
  });

  it('salts: the same password gives a different hash each time', async () => {
    const first = await hashPassword('same password');
    const second = await hashPassword('same password');

    expect(first).not.toBe(second);
    // ...and both still verify.
    expect(await verifyPassword(first, 'same password')).toBe(true);
    expect(await verifyPassword(second, 'same password')).toBe(true);
  });

  it('rejects a wrong password', async () => {
    const stored = await hashPassword('correct horse battery staple');

    expect(await verifyPassword(stored, 'correct horse battery stapl')).toBe(
      false,
    );
    expect(await verifyPassword(stored, 'Correct horse battery staple')).toBe(
      false,
    );
  });

  it('uses the whole password (no 72-byte limit like bcrypt)', async () => {
    const long = 'a'.repeat(100);
    const stored = await hashPassword(long);

    // Same first 72 characters, different end: must NOT match.
    expect(await verifyPassword(stored, 'a'.repeat(72) + 'b')).toBe(false);
  });
});
