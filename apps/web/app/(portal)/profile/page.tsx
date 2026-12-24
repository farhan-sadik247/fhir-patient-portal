import type { Patient } from '@medplum/fhirtypes';
import type { Metadata } from 'next';
import { apiOrNotFound } from '@/lib/api';
import { today } from '@/lib/dates';
import { toProfile } from '@/lib/profile';
import { requireRole } from '@/lib/user';
import { ProfileForm } from './profile-form';

export const metadata: Metadata = { title: 'My profile' };

export default async function ProfilePage() {
  const { patientId, email } = await requireRole('patient');
  const patient = await apiOrNotFound<Patient>(`/fhir/Patient/${patientId}`);

  return (
    <div className="max-w-md space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">My profile</h1>
        <p className="text-slate-600">
          You log in with {email}. This can&apos;t be changed here.
        </p>
      </div>
      <ProfileForm profile={toProfile(patient)} today={today()} />
    </div>
  );
}
