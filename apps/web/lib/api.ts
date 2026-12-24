import 'server-only';
import { notFound, redirect } from 'next/navigation';
import { getToken } from './session';

const API_URL = process.env.API_URL ?? 'http://localhost:3001';

/** The API said no. `messages` are safe to show to the user. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly messages: string[],
  ) {
    super(messages.join(', '));
  }
}

/**
 * Calls the API as the logged-in user and returns the JSON.
 * No valid token (401): to the login page. Any other error: ApiError.
 *
 * redirect() works by throwing. So never catch everything around this call,
 * only ApiError.
 */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = await getToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const response = await send(path, { ...init, headers });
  if (response.status === 401) {
    redirect('/login');
  }
  return readJson<T>(response);
}

/** For a page about one thing: shows not-found.tsx if it doesn't exist. */
export async function apiOrNotFound<T>(path: string): Promise<T> {
  try {
    return await api<T>(path);
  } catch (error) {
    // 400: not even a UUID. For the user both mean the same.
    if (error instanceof ApiError && [400, 404].includes(error.status)) {
      notFound();
    }
    throw error;
  }
}

/** For login and register: no token yet, and a 401 is a normal answer. */
export async function publicApi<T>(path: string, body: unknown): Promise<T> {
  const response = await send(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return readJson<T>(response);
}

async function send(path: string, init: RequestInit): Promise<Response> {
  try {
    // Health data of one person: never in a shared cache.
    return await fetch(`${API_URL}${path}`, { ...init, cache: 'no-store' });
  } catch {
    throw new ApiError(503, [
      'The server is not reachable. Please try again later.',
    ]);
  }
}

async function readJson<T>(response: Response): Promise<T> {
  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw new ApiError(response.status, messagesOf(body));
  }
  return body as T;
}

/** /api sends { message }, /fhir sends an OperationOutcome. */
function messagesOf(body: unknown): string[] {
  const { message, issue } = (body ?? {}) as {
    message?: string | string[];
    issue?: { diagnostics?: string }[];
  };
  const messages = message
    ? [message].flat()
    : (issue ?? []).flatMap(({ diagnostics }) => diagnostics ?? []);
  return messages.length > 0 ? messages : ['Something went wrong.'];
}
