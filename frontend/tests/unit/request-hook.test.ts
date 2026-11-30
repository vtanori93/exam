import { afterEach, expect, it, vi } from 'vitest';
import { handle } from '../../src/hooks.server';
import { sessionPort } from '../../src/lib/modules/auth/infrastructure/session.server';
import { RequestProblem } from '../../src/lib/shared/problem';
import { eventFor } from './fixtures/request-event';

vi.mock(import('../../src/lib/server/telemetry.ts'), () => ({
  incomingRequest: (
    _path: string,
    _method: string,
    _parent: string | null,
    respond: () => Promise<Response>,
  ) => respond(),
}));

afterEach(() => vi.restoreAllMocks());

it('redirige una navegación local cuyo host alterno no coincide con el origen configurado', async () => {
  const event = eventFor(
    new Request('http://localhost:3000/login?session=expired', {
      headers: { Accept: 'text/html', Host: '127.0.0.1:3000' },
    }),
    '/login',
  );
  const resolve = vi.fn();
  const response = await handle({ event, resolve });
  expect(response.status).toBe(302);
  expect(response.headers.get('Location')).toBe(
    'http://localhost:3000/login?session=expired',
  );
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(resolve).not.toHaveBeenCalled();
});

it('resuelve identidad, idioma del documento y política de caché', async () => {
  const event = eventFor(new Request('https://portal.test/'), '/(protected)');
  const expiresAt = 1_800_000_000;
  const payload = Buffer.from(JSON.stringify({ exp: expiresAt })).toString(
    'base64url',
  );
  const token = `header.${payload}.signature`;
  const values = new Map([
    ['customer_session', token],
    ['portal_locale', 'en-MX'],
  ]);
  event.cookies.get.mockImplementation((name) => values.get(name));
  const identity = { id: 'synthetic-id', username: 'portal-user' };
  const identify = vi
    .spyOn(sessionPort, 'identify')
    .mockResolvedValueOnce(identity);
  const response = await handle({
    event,
    resolve: async (_event, options) => {
      const html = await options?.transformPageChunk?.({
        html: '<html lang="es-MX">',
        done: true,
      });
      return new Response(html, {
        headers: { 'Cache-Control': 'public', 'X-Test': 'preserved' },
      });
    },
  });
  expect(identify).toHaveBeenCalledWith(token);
  expect(event.locals.sessionExpiresAt).toBe(expiresAt * 1000);
  expect(event.locals.identity).toEqual(identity);
  expect(await response.text()).toBe('<html lang="en-MX">');
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(response.headers.get('X-Test')).toBe('preserved');
});

it.each([
  [401, { sessionExpired: true }, 2],
  [503, { sessionUnavailable: true }, 0],
])(
  'separa una sesión vencida de una falla del servicio (%s)',
  async (status, state, deletes) => {
    const event = eventFor(
      new Request('https://portal.test/login'),
      '/login',
      'synthetic-session',
    );
    vi.spyOn(sessionPort, 'identify').mockRejectedValueOnce(
      new RequestProblem(status, { message: 'Mensaje seguro.', errors: [] }),
    );
    await handle({ event, resolve: vi.fn().mockResolvedValue(new Response()) });
    expect(event.locals).toMatchObject({ identity: null, ...state });
    expect(event.cookies.delete).toHaveBeenCalledTimes(deletes);
  },
);

it('detecta la expiración marcada por la cookie y evita consultar sesión en rutas públicas', async () => {
  const request = new Request('https://portal.test/login');
  const event = eventFor(request, '/login');
  event.cookies.get.mockImplementation((name) =>
    name === 'customer_session_seen' ? '1' : undefined,
  );
  const identify = vi.spyOn(sessionPort, 'identify');
  const resolve = vi
    .fn()
    .mockImplementation(() => Promise.resolve(new Response()));
  await handle({ event, resolve });
  expect(event.locals.sessionExpired).toBe(true);
  expect(event.cookies.delete).toHaveBeenCalledTimes(2);
  await handle({
    event: eventFor(
      new Request('https://portal.test/api/health'),
      '/api/health',
      'synthetic',
    ),
    resolve,
  });
  expect(identify).not.toHaveBeenCalled();
});

it('preserva las solicitudes HEAD sin intentar validar un cuerpo inexistente', async () => {
  const url = 'https://portal.test/api/customers';
  const event = eventFor(
    new Request(url, { method: 'HEAD' }),
    '/api/customers',
  );
  const response = await handle({
    event,
    resolve: () => Promise.resolve(new Response(null, { status: 200 })),
  });
  expect(response.status).toBe(200);
  expect(response.body).toBeNull();
  expect(response.headers.get('Cache-Control')).toBe('no-store');
});

it.each(['/api/auth/token', '/api/customers'] as const)(
  'responde con un error seguro en la frontera de %s',
  async (route) => {
    const event = eventFor(new Request('https://portal.test' + route), route);
    const response = await handle({
      event,
      resolve: () => Promise.reject(new Error('Synthetic private diagnostic')),
    });
    expect(response.status).toBe(500);
    const body: unknown = await response.json();
    expect(body).toMatchObject(
      route === '/api/auth/token'
        ? { error: 'internal_error' }
        : { success: false, data: null },
    );
    expect(JSON.stringify(body)).not.toContain('Synthetic private diagnostic');
  },
);

it('deja que SvelteKit maneje las excepciones de las páginas', async () => {
  const failure = new Error('Synthetic page error');
  const event = eventFor(new Request('https://portal.test/docs'), '/docs');
  await expect(
    handle({ event, resolve: () => Promise.reject(failure) }),
  ).rejects.toBe(failure);
});

it('redirige al origen IPv4 sin puerto y mantiene la ruta original', async () => {
  const request = new Request('http://127.0.0.1/docs', {
    headers: { Accept: 'text/html', Host: 'localhost' },
  });
  const response = await handle({
    event: eventFor(request, '/docs'),
    resolve: vi.fn(),
  });
  expect(response.headers.get('Location')).toBe('http://127.0.0.1/docs');
});

it('conserva la identidad aunque el token no tenga un vencimiento legible', async () => {
  const event = eventFor(
    new Request('https://portal.test/login'),
    '/login',
    'opaque-token',
  );
  const user = { id: 'identity', username: 'person@example.test' };
  vi.spyOn(sessionPort, 'identify').mockResolvedValueOnce(user);
  await handle({ event, resolve: () => Promise.resolve(new Response()) });
  expect(event.locals.identity).toBe(user);
  expect(event.locals.sessionExpiresAt).toBeUndefined();
});

it('mantiene anónima una visita inicial sin cookies de sesión', async () => {
  const event = eventFor(new Request('https://portal.test/login'), '/login');
  const check = vi.spyOn(sessionPort, 'identify');
  await handle({ event, resolve: () => Promise.resolve(new Response()) });
  expect(event.locals).toEqual({ identity: null });
  expect(event.cookies.delete).not.toHaveBeenCalled();
  expect(check).not.toHaveBeenCalled();
});
