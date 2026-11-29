import { Buffer } from 'node:buffer';
import { privateConfiguration } from '#lib/server/configuration.ts';
import type { Cookies } from '@sveltejs/kit';
import type { AccessToken, Identity, SessionPort } from '../domain/session';
import { backendRequest } from '#lib/server/backend.ts';
import { isRecord, readResponse } from '#lib/shared/problem.ts';

function isAccessToken(value: unknown): value is AccessToken {
  return (
    isRecord(value) &&
    typeof value.access_token === 'string' &&
    value.token_type === 'bearer' &&
    typeof value.expires_in === 'number' &&
    Number.isInteger(value.expires_in) &&
    value.expires_in > 0
  );
}

function isIdentity(value: unknown): value is Identity {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.username === 'string'
  );
}

export function sessionExpiration(token: string): number | undefined {
  const payload = token.split('.')[1];
  if (!payload) return undefined;
  try {
    const claims: unknown = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    );
    if (
      isRecord(claims) &&
      typeof claims.exp === 'number' &&
      Number.isSafeInteger(claims.exp * 1000)
    )
      return claims.exp * 1000;
  } catch {
    return undefined;
  }
  return undefined;
}

export const cookieName = 'customer_session';
export const sessionHint = 'customer_session_seen';

export function forgetSession(cookies: Cookies): void {
  for (const name of [cookieName, sessionHint])
    cookies.delete(name, { path: '/' });
}

export const sessionPort: SessionPort = {
  async issue(username, password) {
    return readResponse<AccessToken>(
      await backendRequest('/auth/token', {
        method: 'POST',
        body: new URLSearchParams({ username, password }),
      }),
      isAccessToken,
      'oauth',
    );
  },
  async identify(token) {
    return readResponse<Identity>(
      await backendRequest('/auth/me', {}, token),
      isIdentity,
    );
  },
};

export function storeSession(cookies: Cookies, url: URL, token: AccessToken) {
  const options = {
    path: '/',
    httpOnly: true,
    sameSite: 'lax' as const,
    secure:
      privateConfiguration().cookieSecure === 'always' ||
      url.protocol === 'https:',
  };
  cookies.set(cookieName, token.access_token, {
    ...options,
    maxAge: token.expires_in,
  });
  cookies.set(sessionHint, '1', {
    ...options,
    maxAge: token.expires_in + 86400,
  });
}
