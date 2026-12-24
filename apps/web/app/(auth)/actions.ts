'use server';

import { redirect } from 'next/navigation';
import { ApiError, publicApi } from '@/lib/api';
import { createSession, deleteSession } from '@/lib/session';

/** What a form gets back when it failed. */
export interface FormState {
  errors?: string[];
  /** Fill the form in again. Never the password. */
  values?: Record<string, string>;
}

export async function login(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const email = text(form, 'email');
  const errors = await startSession('/api/auth/login', {
    email,
    password: text(form, 'password'),
  });
  if (errors) {
    return { errors, values: { email } };
  }
  redirect('/dashboard');
}

export async function register(
  _previous: FormState,
  form: FormData,
): Promise<FormState> {
  const values = {
    given: text(form, 'given'),
    family: text(form, 'family'),
    birthDate: text(form, 'birthDate'),
    gender: text(form, 'gender'),
    email: text(form, 'email'),
  };
  const errors = await startSession('/api/auth/register', {
    ...values,
    password: text(form, 'password'),
  });
  if (errors) {
    return { errors, values };
  }
  redirect('/dashboard');
}

/**
 * The API has no logout: a token is valid until it expires (1 hour). We
 * forget it, and nobody else has it.
 */
export async function logout(): Promise<void> {
  await deleteSession();
  redirect('/login');
}

/** Both routes answer with a token. Returns the errors, if any. */
async function startSession(
  path: string,
  body: Record<string, string>,
): Promise<string[] | undefined> {
  try {
    const { accessToken } = await publicApi<{ accessToken: string }>(
      path,
      body,
    );
    await createSession(accessToken);
  } catch (error) {
    if (error instanceof ApiError) {
      return error.messages;
    }
    throw error;
  }
}

/** A form field could also be a file; we want only text. */
function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}
