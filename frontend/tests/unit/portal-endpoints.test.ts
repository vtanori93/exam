import { afterEach, expect, it, vi } from 'vitest';
import { backendRequest } from '../../src/lib/server/backend';
import { GET as openapi } from '../../src/routes/api/openapi.json/+server';
import { GET as health } from '../../src/routes/api/health/+server';
import { GET as identity } from '../../src/routes/api/auth/me/+server';
import { POST as token } from '../../src/routes/api/auth/token/+server';
import { GET as customer } from '../../src/routes/api/customers/[customer_id]/+server';
import { PATCH as status } from '../../src/routes/api/customers/[customer_id]/status/+server';
import { POST as logout } from '../../src/routes/logout/+server';
import { GET as preferences } from '../../src/routes/preferences/locale/+server';
import { eventFor } from './fixtures/request-event';

vi.mock(import('../../src/lib/server/backend.ts'), async (original) => ({
  ...(await original()),
  backendRequest: vi.fn(),
}));

const origin = 'https://portal.test';
const id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

afterEach(() => vi.resetAllMocks());

it('reenvía salud y OAuth sin adjuntar la cookie de la sesión', async () => {
  const check = eventFor(
    new Request(origin + '/api/health'),
    '/api/health',
    'session',
  );
  const body = new URLSearchParams({
    username: 'synthetic',
    password: 'synthetic',
  });
  const issue = eventFor(
    new Request(origin + '/api/auth/token', {
      method: 'POST',
      body,
      headers: { Origin: origin },
    }),
    '/api/auth/token',
    'session',
  );
  vi.mocked(backendRequest)
    .mockResolvedValueOnce(Response.json({ status: 'ok' }))
    .mockResolvedValueOnce(
      Response.json({ error: 'invalid_grant' }, { status: 400 }),
    );
  expect((await health(check)).status).toBe(200);
  expect((await token(issue)).status).toBe(400);
  expect(backendRequest).toHaveBeenNthCalledWith(
    1,
    '/health',
    {
      method: 'GET',
      signal: check.request.signal,
    },
    undefined,
  );
  expect(backendRequest).toHaveBeenNthCalledWith(
    2,
    '/auth/token',
    {
      method: 'POST',
      signal: issue.request.signal,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    },
    undefined,
  );
});

it('propaga la sesión en identidad y operaciones por identificador', async () => {
  const session = 'synthetic-session';
  const profile = eventFor(
    new Request(origin + '/api/auth/me'),
    '/api/auth/me',
    session,
  );
  const record = eventFor(
    new Request(origin + '/api/customers/' + id),
    '/api/customers/[customer_id]',
    session,
  );
  const change = eventFor(
    new Request(origin + '/api/customers/' + id + '/status', {
      method: 'PATCH',
      body: '{"status":"BLOCKED"}',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
    }),
    '/api/customers/[customer_id]/status',
    session,
  );
  vi.mocked(backendRequest).mockImplementation(() =>
    Promise.resolve(Response.json({})),
  );
  await identity(profile);
  await customer({ ...record, params: { customer_id: id } });
  await status({ ...change, params: { customer_id: id } });
  expect(
    vi
      .mocked(backendRequest)
      .mock.calls.map(([path, request, credential]) => [
        path,
        request?.method,
        credential,
      ]),
  ).toEqual([
    ['/auth/me', 'GET', session],
    ['/customers/' + id, 'GET', session],
    ['/customers/' + id + '/status', 'PATCH', session],
  ]);
});

it('protege el cierre de sesión por origen y borra ambas cookies', () => {
  const event = (source: string) =>
    eventFor(
      new Request(origin + '/logout', {
        method: 'POST',
        headers: { Origin: source },
        body: new URLSearchParams(),
      }),
      '/logout',
    );
  const foreign = event('https://outside.test');
  expect(logout(foreign)).toMatchObject({ status: 403 });
  expect(foreign.cookies.delete).not.toHaveBeenCalled();
  const local = event(origin);
  expect(() => logout(local)).toThrow(
    expect.objectContaining({ status: 303, location: '/login' }),
  );
  expect(local.cookies.delete.mock.calls).toEqual([
    ['customer_session', { path: '/' }],
    ['customer_session_seen', { path: '/' }],
  ]);
});

it.each([
  [undefined, 'es-MX'],
  ['en-MX', 'en-MX'],
  ['unknown', 'es-MX'],
])(
  'devuelve el idioma del portal para la cookie %s',
  async (saved, language) => {
    const event = eventFor(
      new Request(origin + '/preferences/locale'),
      '/preferences/locale',
      saved,
    );
    expect(await (await preferences(event)).text()).toBe(language);
    expect(event.cookies.get).toHaveBeenCalledWith('portal_locale');
  },
);

it('devuelve OpenAPI adaptado y controla respuestas fallidas del backend', async () => {
  const event = eventFor(
    new Request(origin + '/api/openapi.json'),
    '/api/openapi.json',
  );
  const failed = new Response(null, { status: 503 });
  vi.mocked(backendRequest)
    .mockResolvedValueOnce(failed)
    .mockResolvedValueOnce(new Response('Not a JSON document'))
    .mockResolvedValueOnce(
      Response.json({ openapi: '3.1.0', info: {}, paths: {} }),
    );
  expect(await openapi(event)).toBe(failed);
  expect((await openapi(event)).status).toBe(502);
  const document: unknown = await (await openapi(event)).json();
  expect(document).toMatchObject({
    servers: [{ url: '/api' }],
    paths: { '/telemetry': {} },
  });
});
