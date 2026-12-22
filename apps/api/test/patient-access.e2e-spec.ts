import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { toAppointmentData } from './../src/fhir/appointment/appointment.mapper.js';
import { toEncounterData } from './../src/fhir/encounter/encounter.mapper.js';
import { toPatientData } from './../src/fhir/patient/patient.mapper.js';
import { toPractitionerData } from './../src/fhir/practitioner/practitioner.mapper.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { loginAs } from './auth-helper.js';

const FAMILY = 'E2epatientaccess';

type Api = Awaited<ReturnType<typeof loginAs>>;

// Needs Postgres running. Made once, deleted at the end. Nusrat's links:
//   booked    → appointment
//   walkIn    → encounter only
//   cancelled → cancelled appointment only
//   stranger  → nothing (but Tanvir has an appointment with them)
describe('Practitioners see only their own patients (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let patients: Record<'booked' | 'walkIn' | 'cancelled' | 'stranger', string>;
  let doctors: string[] = [];
  let asNusrat: Api;
  let asTanvir: Api;
  let asAdmin: Api;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);

    const patient = async (given: string) =>
      (
        await prisma.patient.create({
          data: toPatientData({
            resourceType: 'Patient',
            name: [{ family: FAMILY, given: [given] }],
          }),
        })
      ).id;
    const doctor = async () =>
      (
        await prisma.practitioner.create({
          data: toPractitionerData({
            resourceType: 'Practitioner',
            name: [{ family: FAMILY }],
          }),
        })
      ).id;
    patients = {
      booked: await patient('A'),
      walkIn: await patient('B'),
      cancelled: await patient('C'),
      stranger: await patient('D'),
    };
    const nusrat = await doctor();
    const tanvir = await doctor();
    doctors = [nusrat, tanvir];

    const appointment = (
      patientId: string,
      doctorId: string,
      status: 'booked' | 'cancelled' = 'booked',
    ) =>
      prisma.appointment.create({
        data: toAppointmentData({
          resourceType: 'Appointment',
          status,
          start: '2035-03-05T04:00:00Z',
          end: '2035-03-05T04:20:00Z',
          participant: [
            {
              actor: { reference: `Patient/${patientId}` },
              status: 'accepted',
            },
            {
              actor: { reference: `Practitioner/${doctorId}` },
              status: 'accepted',
            },
          ],
        }),
      });
    await appointment(patients.booked, nusrat);
    await appointment(patients.cancelled, nusrat, 'cancelled');
    await appointment(patients.stranger, tanvir);
    await prisma.encounter.create({
      data: toEncounterData({
        resourceType: 'Encounter',
        status: 'in-progress',
        class: { code: 'AMB' },
        subject: { reference: `Patient/${patients.walkIn}` },
        participant: [{ individual: { reference: `Practitioner/${nusrat}` } }],
        period: { start: '2035-03-05T05:00:00Z' },
      }),
    });

    asNusrat = await loginAs(app, 'practitioner', { practitionerId: nusrat });
    asTanvir = await loginAs(app, 'practitioner', { practitionerId: tanvir });
    asAdmin = await loginAs(app, 'admin');
  });

  afterAll(async () => {
    const ours = { practitionerId: { in: doctors } };
    await prisma.encounter.deleteMany({ where: ours });
    await prisma.appointment.deleteMany({ where: ours });
    await prisma.patient.deleteMany({ where: { family: FAMILY } });
    await prisma.practitioner.deleteMany({ where: { id: { in: doctors } } });
    await app.close();
  });

  it.each<[keyof typeof patients, number]>([
    ['booked', 200],
    ['walkIn', 200],
    ['cancelled', 404],
    ['stranger', 404],
  ])('read: %s → %i', async (who, status) => {
    await asNusrat.get(`/fhir/Patient/${patients[who]}`).expect(status);
  });

  async function search(api: Api, query = `family=${FAMILY}`) {
    const res = await api.get(`/fhir/Patient?${query}`).expect(200);
    const entries = res.body.entry as { resource: { id: string } }[];
    // The total must not reveal that more patients exist.
    expect(res.body.total).toBe(entries.length);
    return entries.map((entry) => entry.resource.id);
  }

  it('search: only their own, and the total too', async () => {
    const { booked, walkIn, cancelled, stranger } = patients;
    expect(await search(asNusrat)).toEqual([booked, walkIn]);
    expect(await search(asTanvir)).toEqual([stranger]);
    expect(await search(asNusrat, `_id=${stranger}`)).toEqual([]);
    expect(await search(asAdmin)).toEqual([
      booked,
      walkIn,
      cancelled,
      stranger,
    ]);
  });

  it('403 for a practitioner account with no linked record', async () => {
    const api = await loginAs(app, 'practitioner');
    await api.get('/fhir/Patient').expect(403);
    await api.get(`/fhir/Patient/${patients.booked}`).expect(403);
  });
});
