import { argon2id, hash, verify } from 'argon2';

/**
 * Password hashing with argon2id (ADR-013).
 * https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
 *
 * Plain functions, no Nest provider: there are no dependencies to inject
 * (same idea as the fhir/common helpers).
 */

/**
 * The cost settings, written out so you can see them (they are also the
 * library's defaults). Above OWASP's minimum for argon2id
 * (19 MiB, 2 iterations, 1 lane). Each hash takes about 0.1 s and 64 MiB:
 * slow on purpose, so guessing millions of passwords is too slow too.
 */
const HASH_OPTIONS = {
  type: argon2id,
  memoryCost: 64 * 1024, // KiB → 64 MiB
  timeCost: 3, // iterations
  parallelism: 4, // lanes
} as const;

/**
 * `"correct horse"` → `"$argon2id$v=19$m=65536,t=3,p=4$<salt>$<hash>"`.
 * A new random salt every time, so the same password never gives the same
 * string twice. The salt and settings are inside the string: store it as is.
 */
export function hashPassword(password: string): Promise<string> {
  return hash(password, HASH_OPTIONS);
}

/**
 * Does `password` match the stored hash? Reads the salt and settings from
 * the hash string, hashes `password` the same way, and compares the results
 * in constant time (so timing doesn't leak how much of it matched).
 */
export function verifyPassword(
  passwordHash: string,
  password: string,
): Promise<boolean> {
  return verify(passwordHash, password);
}
