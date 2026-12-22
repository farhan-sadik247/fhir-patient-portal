/**
 * Fills the local database with fake users, appointments and visits:
 * `npm run seed`.
 * https://www.prisma.io/docs/orm/prisma-migrate/workflows/seeding
 *
 * A plain script: Nest isn't started, so there's no dependency injection and
 * we create the Prisma client ourselves. It reuses the app's mappers and
 * hashPassword, so rows look exactly like the ones the API writes.
 *
 * Safe to run again: existing accounts are skipped, never changed or deleted.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { toAppointmentData } from '../src/fhir/appointment/appointment.mapper.js';
import { toEncounterData } from '../src/fhir/encounter/encounter.mapper.js';
import { toPatientData } from '../src/fhir/patient/patient.mapper.js';
import { toPractitionerData } from '../src/fhir/practitioner/practitioner.mapper.js';
import { type Prisma, PrismaClient } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/users/password.js';
import { ADMIN_EMAIL, PATIENTS, PRACTITIONERS } from './seed/seed-data.js';
import { readSeedEnv } from './seed/seed-env.js';
import {
  type IdOf,
  VISITS,
  seedAppointment,
  seedEncounter,
  tookPlace,
} from './seed/seed-visits.js';

const env = readSeedEnv(process.env);
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
});

/** A User to create, with its linked Patient or Practitioner, but no hash yet. */
type NewUser = Omit<Prisma.UserCreateInput, 'passwordHash'>;

/** Creates the user, unless the email is taken. Returns true if created. */
async function createIfMissing(user: NewUser): Promise<boolean> {
  const existing = await prisma.user.findUnique({
    where: { email: user.email },
    select: { id: true },
  });
  if (existing) return false;

  const passwordHash = await hashPassword(env.SEED_PASSWORD);
  await prisma.user.create({ data: { ...user, passwordHash } });
  return true;
}

async function seedUsers(): Promise<void> {
  const users: NewUser[] = [
    { email: ADMIN_EMAIL, role: 'admin' },
    // `practitioner: { create }` is a nested write: Prisma inserts both rows
    // in one transaction, so there's never a doctor without an account.
    ...PRACTITIONERS.map(({ email, resource }): NewUser => ({
      email,
      role: 'practitioner',
      practitioner: { create: toPractitionerData(resource) },
    })),
    ...PATIENTS.map(({ email, resource }): NewUser => ({
      email,
      role: 'patient',
      patient: { create: toPatientData(resource) },
    })),
  ];

  let created = 0;
  // One at a time, not Promise.all: each argon2 hash needs 64 MiB of memory.
  for (const user of users) {
    if (await createIfMissing(user)) created++;
  }
  console.log(
    `Users: ${created} created, ${users.length - created} already there.`,
  );
}

/**
 * Creates the appointments and visits, unless the seeded doctors already have
 * any: then someone has been using the database, and we leave it alone.
 */
async function seedVisits(): Promise<void> {
  const emails = [...PRACTITIONERS, ...PATIENTS].map((person) => person.email);
  const users = await prisma.user.findMany({
    where: { email: { in: emails } },
    select: { email: true, patientId: true, practitionerId: true },
  });
  const idOf: IdOf = (email) => {
    const user = users.find((u) => u.email === email);
    const id = user?.practitionerId ?? user?.patientId;
    if (!id) throw new Error(`${email} has no Patient or Practitioner`);
    return id;
  };

  const ofOurDoctors = {
    practitionerId: { in: PRACTITIONERS.map(({ email }) => idOf(email)) },
  };
  const existing =
    (await prisma.appointment.count({ where: ofOurDoctors })) +
    (await prisma.encounter.count({ where: ofOurDoctors }));
  if (existing > 0) {
    console.log('Visits: skipped, the seeded doctors already have some.');
    return;
  }

  const now = new Date();
  // All or nothing. If it stopped halfway, the next run would see "some
  // exist" and never add the rest.
  await prisma.$transaction(async (tx) => {
    for (const visit of VISITS) {
      const appointment = seedAppointment(visit, now, idOf);
      const row =
        appointment &&
        (await tx.appointment.create({ data: toAppointmentData(appointment) }));
      if (tookPlace(visit)) {
        await tx.encounter.create({
          data: toEncounterData(seedEncounter(visit, now, idOf, row?.id)),
        });
      }
    }
  });
  console.log(`Visits: ${VISITS.length} created.`);
}

try {
  await seedUsers();
  await seedVisits();
} finally {
  // Close the connection, also after an error.
  await prisma.$disconnect();
}
