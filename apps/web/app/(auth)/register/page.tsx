import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { today } from '@/lib/dates';
import { RegisterForm } from './register-form';

export const metadata: Metadata = { title: 'Create an account' };

export default async function RegisterPage() {
  // Render per request. Built once, "today" would stay the day of the build.
  await connection();

  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Create an account</h1>
      <RegisterForm today={today()} />
      <p className="mt-4 text-sm text-slate-600">
        Already registered?{' '}
        <Link href="/login" className="text-teal-700 underline">
          Log in
        </Link>
      </p>
    </>
  );
}
