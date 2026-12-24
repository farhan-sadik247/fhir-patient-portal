import Link from 'next/link';
import type { ReactNode } from 'react';
import { logout } from '@/app/(auth)/actions';
import { requireUser } from '@/lib/user';
import type { User } from '@/lib/types';

/** The menu of each role. It grows with the next lessons. */
const MENU: Record<User['role'], { href: string; label: string }[]> = {
  patient: [
    { href: '/dashboard', label: 'Dashboard' },
    { href: '/doctors', label: 'Doctors' },
    { href: '/appointments', label: 'Appointments' },
    { href: '/prescriptions', label: 'Prescriptions' },
    { href: '/results', label: 'Results' },
    { href: '/uploads', label: 'Lab reports' },
    { href: '/profile', label: 'Profile' },
  ],
  practitioner: [
    { href: '/schedule', label: 'Schedule' },
    { href: '/patients', label: 'My patients' },
  ],
  admin: [{ href: '/dashboard', label: 'Dashboard' }],
};

/** Everything behind the login. */
export default async function PortalLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requireUser();

  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <span className="font-semibold text-teal-800">Patient Portal</span>
          <nav aria-label="Main" className="flex flex-wrap gap-x-4 gap-y-1">
            {MENU[user.role].map(({ href, label }) => (
              <Link key={href} href={href} className="hover:underline">
                {label}
              </Link>
            ))}
          </nav>
          <form action={logout} className="ml-auto flex items-center gap-3">
            <span className="text-sm text-slate-600">{user.email}</span>
            <button type="submit" className="text-sm text-teal-700 underline">
              Log out
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-8">{children}</main>
    </>
  );
}
