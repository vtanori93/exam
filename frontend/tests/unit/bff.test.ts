import { afterEach, expect, it, vi } from 'vitest';
import { backendRequest } from '../../src/lib/server/backend';
import { customerPath } from '../../src/lib/server/bff';
import { GET, POST } from '../../src/routes/api/customers/+server';

import { eventFor } from './fixtures/request-event';

vi.mock(import('../../src/lib/server/backend.ts'), async (original) => ({
  ...(await original()),
  backendRequest: vi.fn(),
}));

afterEach(() => vi.resetAllMocks());

function customerEvent(request: Request, token?: string) {
  return eventFor(request, '/api/customers', token);
}

it('solo reenvía filtros reconocidos y cabeceras públicas', async () => {
  const event = customerEvent(
    new Request(
      'https://portal.test/api/customers?page=2&search=Ana&extra=secret',
    ),
    'synthetic-session',
  );
  const body = { success: true, data: [] };
  vi.mocked(backendRequest).mockResolvedValueOnce(
    Response.json(body, {
      headers: {
        'X-Request-Id': 'synthetic',
        'X-Total-Count': '25',
        'Set-Cookie': 'private=secret',
      },
    }),
  );

  const response = await GET(event);
  expect(backendRequest).toHaveBeenCalledWith(
    '/customers?search=Ana&page=2',
    { method: 'GET', signal: event.request.signal },
    'synthetic-session',
  );
  expect(await response.json()).toEqual(body);
  expect(response.headers.get('X-Total-Count')).toBe('25');
  expect(response.headers.get('X-Request-Id')).toBe('synthetic');
  expect(response.headers.get('Set-Cookie')).toBeNull();
});

it('prefiere el token explícito y conserva la cookie ante su rechazo', async () => {
  const event = customerEvent(
    new Request('https://portal.test/api/customers', {
      headers: { Authorization: 'bEaReR explicit' },
    }),
    'synthetic-cookie',
  );
  vi.mocked(backendRequest).mockResolvedValueOnce(
    new Response(null, {
      status: 401,
      headers: { 'WWW-Authenticate': 'Bearer' },
    }),
  );

  const response = await GET(event);
  expect(backendRequest).toHaveBeenCalledWith(
    '/customers',
    { method: 'GET', signal: event.request.signal },
    'explicit',
  );
  expect(response.status).toBe(401);
  expect(response.headers.get('WWW-Authenticate')).toBe('Bearer');
  expect(event.cookies.delete).not.toHaveBeenCalled();
});

it('borra ambas cookies si el upstream rechaza la sesión del navegador', async () => {
  const event = customerEvent(
    new Request('https://portal.test/api/customers'),
    'expired',
  );
  vi.mocked(backendRequest).mockResolvedValueOnce(
    new Response(null, { status: 401 }),
  );

  expect((await GET(event)).status).toBe(401);
  expect(event.cookies.delete.mock.calls).toEqual([
    ['customer_session', { path: '/' }],
    ['customer_session_seen', { path: '/' }],
  ]);
});

it.each([undefined, 'Basic explicit'])(
  'rechaza peticiones sin token válido (%s)',
  async (authorization) => {
    const request = new Request('https://portal.test/api/customers', {
      headers: authorization ? { authorization } : {},
    });
    const event = customerEvent(request, authorization ? 'session' : undefined);
    expect((await GET(event)).status).toBe(401);
    expect(backendRequest).not.toHaveBeenCalled();
  },
);

it.each([
  ['https://another.test', 'application/json', 403],
  ['https://portal.test', 'text/plain', 415],
  ['https://portal.test', undefined, 415],
])(
  'rechaza escrituras con origen o tipo de contenido inválidos',
  async (origin, type, status) => {
    const request = new Request('https://portal.test/api/customers', {
      method: 'POST',
      headers: { Origin: origin, ...(type ? { 'Content-Type': type } : {}) },
    });
    expect((await POST(customerEvent(request, 'session'))).status).toBe(status);
    expect(backendRequest).not.toHaveBeenCalled();
  },
);

it('reenvía el cuerpo JSON y conserva Retry-After', async () => {
  const body = JSON.stringify({ name: 'Ana', email: 'ana@example.test' });
  const event = customerEvent(
    new Request('https://portal.test/api/customers', {
      method: 'POST',
      headers: {
        Origin: 'https://portal.test',
        'Content-Type': 'application/json; charset=utf-8',
      },
      body,
    }),
    'session',
  );
  vi.mocked(backendRequest).mockResolvedValueOnce(
    new Response(null, {
      status: 429,
      headers: { 'Retry-After': '7' },
    }),
  );
  const response = await POST(event);
  expect(backendRequest).toHaveBeenCalledWith(
    '/customers',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: event.request.signal,
      body,
    },
    'session',
  );
  expect(response.status).toBe(429);
  expect(response.headers.get('Retry-After')).toBe('7');
});

it('acepta UUID y evita que identificadores inválidos cambien la ruta del upstream', () => {
  const id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  expect(customerPath(id)).toBe(`/customers/${id}`);
  expect(customerPath('../../auth/token', '/status')).toBe(
    '/customers/invalid/status',
  );
});
