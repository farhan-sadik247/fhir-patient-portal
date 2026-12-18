import { Prisma } from '../../generated/prisma/client.js';

/** Prisma's "an operation needed a record that was not found" error (P2025). */
export function isRecordNotFound(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2025'
  );
}
