import type { RequestEvent } from '@sveltejs/kit';
import { publicApiHeaders } from '#lib/shared/api-error.ts';
import { backendRequest, problem } from './backend';
import {
  cookieName,
  forgetSession,
} from '#lib/modules/auth/infrastructure/session.server.ts';

export function checkWrite(
  event: RequestEvent,
  contentType: string,
  oauth = false,
) {
  if (event.request.headers.get('origin') !== event.url.origin) {
    return problem(403, 'El origen de la solicitud no está permitido.', {
      oauth,
    });
  }
  const actual = event.request.headers
    .get('content-type')
    ?.split(';')[0]
    ?.trim()
    .toLowerCase();
  if (actual !== contentType)
    return problem(415, 'El tipo de contenido no está permitido.', { oauth });
  return undefined;
}

export async function forward(
  event: RequestEvent,
  path: string,
  options: { protected?: boolean; contentType?: string } = {},
) {
  const { request, cookies } = event;
  const contentType = options.contentType;
  if (contentType) {
    const invalid = checkWrite(event, contentType, path === '/auth/token');
    if (invalid) return invalid;
  }

  const authorization = request.headers.get('authorization');
  const bearer = authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
  const cookie = options.protected ? cookies.get(cookieName) : undefined;
  const token = options.protected
    ? authorization
      ? bearer
      : cookie
    : undefined;
  if (options.protected && !token)
    return problem(401, 'Inicia sesión para continuar.');

  const response = await backendRequest(
    path,
    {
      method: request.method,
      signal: request.signal,
      ...(contentType
        ? {
            headers: { 'Content-Type': contentType },
            body: await request.text(),
          }
        : {}),
    },
    token,
  );
  if (response.status === 401 && cookie && !authorization)
    forgetSession(cookies);

  const headers = publicApiHeaders(response.headers);
  const type = response.headers.get('content-type');
  if (type) headers.set('Content-Type', type);
  return new Response(response.body, { status: response.status, headers });
}

export function customerPath(customerId: string, suffix = '') {
  return /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(
    customerId,
  )
    ? `/customers/${customerId}${suffix}`
    : '/customers/invalid' + suffix;
}
