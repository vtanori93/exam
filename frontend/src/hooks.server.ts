import { localeCookie, resolveLocale } from '#lib/shared/i18n/locale.ts';
import { incomingRequest } from '#lib/server/telemetry.ts';
import type { Handle } from '@sveltejs/kit/hooks';
import { identify } from '#lib/modules/auth/application/queries.ts';
import {
  cookieName,
  forgetSession,
  sessionHint,
  sessionExpiration,
  sessionPort,
} from '#lib/modules/auth/infrastructure/session.server.ts';
import { problem } from '#lib/server/backend.ts';
import { normalizeApiResponse } from '#lib/server/api-response.ts';
import { RequestProblem } from '#lib/shared/problem.ts';

export const handle: Handle = ({ event, resolve }) => {
  const alternateHost =
    event.url.hostname === 'localhost'
      ? '127.0.0.1'
      : event.url.hostname === '127.0.0.1'
        ? 'localhost'
        : undefined;
  if (
    alternateHost &&
    event.url.protocol === 'http:' &&
    event.request.method === 'GET' &&
    event.request.headers.get('accept')?.includes('text/html') &&
    event.request.headers.get('host') ===
      alternateHost + (event.url.port ? ':' + event.url.port : '')
  ) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: event.url.origin + event.url.pathname + event.url.search,
        'Cache-Control': 'no-store',
      },
    });
  }
  return incomingRequest(
    event.route.id ?? 'unmatched',
    event.request.method,
    event.request.headers.get('traceparent'),
    async () => {
      event.locals.identity = null;
      if (
        event.route.id?.startsWith('/(protected)') ||
        event.route.id === '/login'
      ) {
        const token = event.cookies.get(cookieName);
        if (token) {
          try {
            event.locals.identity = await identify(sessionPort, token);
            const expiresAt = sessionExpiration(token);
            if (expiresAt !== undefined)
              event.locals.sessionExpiresAt = expiresAt;
          } catch (error) {
            if (error instanceof RequestProblem && error.status === 401) {
              event.locals.sessionExpired = true;
              forgetSession(event.cookies);
            } else {
              event.locals.sessionUnavailable = true;
            }
          }
        } else if (event.cookies.get(sessionHint)) {
          event.locals.sessionExpired = true;
          forgetSession(event.cookies);
        }
      }
      const locale = resolveLocale(event.cookies.get(localeCookie));
      const path = event.url.pathname;
      const api = path === '/api' || path.startsWith('/api/');
      const resolved = await resolve(event, {
        transformPageChunk: ({ html }) =>
          html.replace('<html lang="es-MX">', `<html lang="${locale}">`),
      }).catch((error: unknown) => {
        if (!api) throw error;
        return problem(500, 'Ocurrió un error interno.', {
          oauth: path === '/api/auth/token',
        });
      });
      const response =
        api && event.request.method !== 'HEAD'
          ? await normalizeApiResponse(path, resolved)
          : resolved;
      const headers = new Headers(response.headers);
      headers.set('Cache-Control', 'no-store');
      return new Response(response.body, { status: response.status, headers });
    },
  );
};
