import type { Metadata } from 'next';
import Link from 'next/link';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Log in' };

export default function LoginPage() {
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">Log in</h1>
      <LoginForm />
      <p className="mt-4 text-sm text-slate-600">
        New here?{' '}
        <Link href="/register" className="text-teal-700 underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
