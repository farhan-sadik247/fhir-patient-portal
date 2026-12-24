import type { Metadata } from 'next';
import Link from 'next/link';
import { requireUser } from '@/lib/user';

export const metadata: Metadata = { title: 'Dashboard' };

const PATIENT_LINKS = [
  {
    href: '/doctors',
    title: 'Find a doctor',
    text: 'See the free times and book an appointment.',
  },
  {
    href: '/appointments',
    title: 'My appointments',
    text: 'What is coming up, and what is behind you.',
  },
  {
    href: '/uploads',
    title: 'Upload a lab report',
    text: 'We read the results from your PDF, and you check them.',
  },
];

export default async function DashboardPage() {
  const user = await requireUser();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      {user.role === 'patient' ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {PATIENT_LINKS.map(({ href, title, text }) => (
            <li key={href}>
              <Link
                href={href}
                className="block h-full rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-teal-600"
              >
                <span className="font-medium">{title}</span>
                <span className="block text-sm text-slate-600">{text}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>There is nothing here for your role ({user.role}) yet.</p>
      )}
    </div>
  );
}
