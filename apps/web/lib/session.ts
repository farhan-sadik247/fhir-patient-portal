import 'server-only';
import { cookies } from 'next/headers';

const COOKIE = 'session';

/**
 * Keeps the API's token in a cookie.
 * - httpOnly: JavaScript in the browser can't read it, so an injected script
 *   can't steal it.
 * - sameSite lax: other websites can't send it along with a POST.
 * Only works in a Server Action or a Route Handler.
 */
export async function createSession(accessToken: string): Promise<void> {
  (await cookies()).set(COOKIE, accessToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: expiryOf(accessToken),
  });
}

export async function deleteSession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

export async function getToken(): Promise<string | undefined> {
  return (await cookies()).get(COOKIE)?.value;
}

/**
 * The cookie ends together with the token. We only read the token here; the
 * API checks its signature on every request.
 */
function expiryOf(token: string): Date {
  const payload = Buffer.from(token.split('.')[1], 'base64url').toString();
  const { exp } = JSON.parse(payload) as { exp: number };
  return new Date(exp * 1000);
}
