import { outgoingRequest } from './telemetry';
import { privateConfiguration } from './configuration';
import { trace } from '@opentelemetry/api';
import { apiProblem, type ApiProblemOptions } from '#lib/shared/api-error.ts';

export function problem(
  status: number,
  message: string,
  options?: ApiProblemOptions,
) {
  return apiProblem(status, message, {
    ...options,
    traceId: trace.getActiveSpan()?.spanContext().traceId ?? null,
  });
}

export async function backendRequest(
  path: string,
  init: RequestInit = {},
  token?: string,
) {
  const oauth = path === '/auth/token';
  try {
    const config = privateConfiguration();
    const upstream = new URL(config.apiUrl);
    const queryStart = path.indexOf('?');
    upstream.pathname = queryStart === -1 ? path : path.slice(0, queryStart);
    upstream.search = queryStart === -1 ? '' : path.slice(queryStart);
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return await outgoingRequest(
      path,
      init.method ?? 'GET',
      headers,
      async () => {
        try {
          const timeout = AbortSignal.timeout(config.timeoutMs);
          return await fetch(upstream, {
            ...init,
            headers,
            redirect: 'error',
            signal: init.signal
              ? AbortSignal.any([init.signal, timeout])
              : timeout,
          });
        } catch (error) {
          if (error instanceof DOMException && error.name === 'TimeoutError') {
            return problem(
              504,
              'La API de clientes tardó demasiado en responder.',
              { oauth },
            );
          }
          return problem(
            503,
            'La API de clientes no está disponible. Intenta de nuevo.',
            { oauth },
          );
        }
      },
    );
  } catch {
    return problem(
      503,
      'La API de clientes no está disponible. Intenta de nuevo.',
      { oauth },
    );
  }
}
