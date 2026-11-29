import { trace } from '@opentelemetry/api';
import type { Cookies, RequestEvent } from '@sveltejs/kit';
import { vi } from 'vitest';

export function eventFor<Route extends RequestEvent['route']['id']>(
  request: Request,
  route: Route,
  token?: string,
) {
  const span = trace.getTracer('test').startSpan('test-request');
  const matched: { id: Route } = { id: route };
  const locals: App.Locals = { identity: null };
  const event = {
    request,
    url: new URL(request.url),
    cookies: {
      get: vi.fn<Cookies['get']>().mockReturnValue(token),
      getAll: vi.fn<Cookies['getAll']>(),
      delete: vi.fn<Cookies['delete']>(),
      parse: vi.fn<Cookies['parse']>(),
      serialize: vi.fn<Cookies['serialize']>(),
      set: vi.fn<Cookies['set']>(),
    },
    locals,
    params: {},
    route: matched,
    platform: undefined,
    fetch: vi.fn<typeof fetch>(),
    getClientAddress: () => '127.0.0.1',
    setHeaders: vi.fn(),
    isDataRequest: false,
    isRemoteRequest: false,
    isSubRequest: false,
    tracing: { enabled: false, root: span, current: span },
  } satisfies RequestEvent;
  return event;
}
