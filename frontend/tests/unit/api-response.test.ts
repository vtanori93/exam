import { expect, it } from 'vitest';
import { normalizeApiResponse } from '../../src/lib/server/api-response';
import { handle } from '../../src/hooks.server';
import { eventFor } from './fixtures/request-event';

const stringValue: unknown = expect.any(String);

const meta = {
  request_id: 'a'.repeat(32),
  trace_id: null,
  timestamp: '2026-01-01T00:00:00Z',
  pagination: null,
};

it('conserva una sola envoltura y la correlación del backend', async () => {
  const body = {
    success: false,
    data: null,
    error: {
      code: 'conflict',
      message: 'Correo registrado.',
      details: [
        { field: 'email', code: 'duplicate_email', message: 'Ya existe.' },
      ],
    },
    meta,
  };
  const upstream = Response.json(body, {
    status: 409,
    headers: { 'Content-Length': '555', 'Set-Cookie': 'private=synthetic' },
  });
  const response = await normalizeApiResponse('/api/customers', upstream);
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual(body);
  expect(response.headers.get('X-Request-Id')).toBe(meta.request_id);
  expect(response.headers.get('Content-Length')).toBeNull();
  expect(response.headers.get('Set-Cookie')).toBeNull();
});

it.each([
  400, 401, 403, 404, 405, 408, 413, 415, 418, 422, 429, 500, 502, 503, 504,
])(
  'normaliza un error ajeno al contrato y conserva el estado %s',
  async (status) => {
    const event = eventFor(new Request('https://portal.test/api/falta'), null);
    const response = await handle({
      event,
      resolve: () =>
        Promise.resolve(
          new Response('<html>mensaje-interno-sintético</html>', {
            status,
            headers: {
              Allow: 'GET',
              'Retry-After': '9',
              'Content-Type': 'text/html',
            },
          }),
        ),
    });
    expect(response.status).toBe(status);
    expect(response.headers.get('Allow')).toBe('GET');
    expect(response.headers.get('Retry-After')).toBe('9');
    expect(response.headers.get('Content-Type')).toMatch(/application\/json/);
    const body: unknown = await response.json();
    expect(body).toMatchObject({
      success: false,
      data: null,
      error: {
        code: stringValue,
        message: stringValue,
        details: [],
      },
      meta: {
        request_id: response.headers.get('X-Request-Id'),
        pagination: null,
      },
    });
    expect(JSON.stringify(body)).not.toContain('mensaje-interno-sintético');
  },
);

it('rechaza éxitos incompletos y conserva los protocolos especiales', async () => {
  const invalid = await normalizeApiResponse(
    '/api/customers',
    Response.json({ success: true, data: [] }),
  );
  expect(invalid.status).toBe(502);
  expect(await invalid.json()).toMatchObject({
    error: { code: 'invalid_upstream' },
  });

  const oauth = {
    error: 'invalid_grant',
    error_description: 'Credenciales inválidas.',
  };
  expect(
    await (
      await normalizeApiResponse(
        '/api/auth/token',
        Response.json(oauth, { status: 400 }),
      )
    ).json(),
  ).toEqual(oauth);
  const health = await normalizeApiResponse(
    '/api/health',
    Response.json({ status: 'ok' }),
  );
  expect(await health.json()).toEqual({ status: 'ok' });
  const empty = new Response(null, { status: 204 });
  expect(await normalizeApiResponse('/api/telemetry', empty)).toBe(empty);
});

it.each([
  { access_token: '', token_type: 'bearer', expires_in: 900 },
  { access_token: 'synthetic-token', token_type: 'refresh', expires_in: 900 },
  { access_token: 'synthetic-token', token_type: 'bearer', expires_in: '900' },
  { access_token: 'synthetic-token', token_type: 'bearer', expires_in: 0.5 },
  { access_token: 'synthetic-token', token_type: 'bearer', expires_in: 0 },
])('rechaza tokens fuera del contrato OAuth2 (%j)', async (body) => {
  const response = await normalizeApiResponse(
    '/api/auth/token',
    Response.json(body),
  );
  expect(response.status).toBe(502);
  expect(await response.json()).toMatchObject({ error: 'invalid_upstream' });
});

it('preserva el token válido y la respuesta de negocio válida', async () => {
  const token = {
    access_token: 'synthetic-token',
    token_type: 'bearer',
    expires_in: 900,
  };
  const response = await normalizeApiResponse(
    '/api/auth/token',
    Response.json(token),
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(token);
  const body = { success: true, data: [], error: null, meta };
  const list = await normalizeApiResponse(
    '/api/customers',
    Response.json(body),
  );
  expect(list.status).toBe(200);
  expect(await list.json()).toEqual(body);
  expect(list.headers.get('X-Request-Id')).toBe(meta.request_id);
});

it('preserva OpenAPI, redirecciones y reinicio de contenido', async () => {
  const openapi = Response.json({ openapi: '3.1.0', paths: {} });
  expect(await normalizeApiResponse('/api/openapi.json', openapi)).toBe(
    openapi,
  );
  for (const response of [
    new Response(null, { status: 205 }),
    Response.redirect('https://portal.test/docs', 303),
  ])
    expect(await normalizeApiResponse('/api/customers', response)).toBe(
      response,
    );
});
