import 'server-only';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { api } from './api';
import { getToken } from './session';
import type { User } from './types';

/**
 * The logged-in user; otherwise to the login page.
 * cache(): the layout and the page both ask, but the API is called once.
 */
export const requireUser = cache(async (): Promise<User> => {
  if (!(await getToken())) {
    redirect('/login');
  }
  return api<User>('/api/auth/me');
});

/**
 * For pages of one role. Call it in every page: a layout doesn't run again
 * when you go from one page to the next. The API checks everything itself;
 * this only avoids pages that can't work.
 */
export async function requireRole(role: User['role']): Promise<User> {
  const user = await requireUser();
  if (user.role !== role) {
    redirect('/dashboard');
  }
  return user;
}
