import { Prisma } from '../../generated/prisma/client.js';

/** Prisma's "an operation needed a record that was not found" error (P2025). */
export function isRecordNotFound(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2025'
  );
}

/**
 * Name of the foreign key that rejected a row (P2003), e.g.
 * `Appointment_patientId_fkey`: the row points to something that doesn't
 * exist. `undefined` for any other error.
 */
export function foreignKeyViolation(error: unknown): string | undefined {
  return isKnownError(error) && error.code === 'P2003'
    ? driverCause(error)?.constraint?.index
    : undefined;
}

/**
 * Name of the unique index that rejected a row (P2002), e.g.
 * `User_email_key`. `undefined` for any other error.
 *
 * Many tutorials read `meta.target`, but with a driver adapter Prisma 7
 * doesn't set it. Checked against the real database; see Lesson 19.
 */
export function uniqueViolationIndex(error: unknown): string | undefined {
  return isKnownError(error) && error.code === 'P2002'
    ? driverCause(error)?.constraint?.index
    : undefined;
}

/**
 * True if a Postgres exclusion constraint rejected the row. Prisma has no code
 * of its own for this (P2039 = "some database error"), so we read Postgres's
 * code: 23P01. https://www.postgresql.org/docs/17/errcodes-appendix.html
 */
export function isExclusionViolation(error: unknown): boolean {
  return isKnownError(error) && driverCause(error)?.originalCode === '23P01';
}

function isKnownError(
  error: unknown,
): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError;
}

interface DriverCause {
  originalCode?: string;
  constraint?: { index?: string };
}

/** With a driver adapter, the original Postgres error is nested in `meta`. */
function driverCause(
  error: Prisma.PrismaClientKnownRequestError,
): DriverCause | undefined {
  const meta = error.meta as
    { driverAdapterError?: { cause?: DriverCause } } | undefined;
  return meta?.driverAdapterError?.cause;
}
