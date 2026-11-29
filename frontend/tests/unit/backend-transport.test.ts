import { afterEach, expect, it, vi } from 'vitest';
import { backendRequest, problem } from '../../src/lib/server/backend';
import { privateConfiguration } from '../../src/lib/server/configuration';

vi.mock('../../src/lib/server/configuration', () => ({
  privateConfiguration: vi.fn(() => ({
    apiUrl: 'http://upstream.test',
    timeoutMs: 100,
  })),
}));
vi.mock('../../src/lib/server/telemetry', () => ({
  outgoingRequest: (
    _path: string,
    _method: string,
    _headers: Headers,
    forward: () => Promise<Response>,
  ) => forward(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('envía la consulta al upstream privado y compone la cancelación', async () => {
  const response = Response.json({ ok: true });
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetcher);
  const controller = new AbortController();

  await expect(
    backendRequest(
      '/customers?page=2',
      { signal: controller.signal, headers: { Accept: 'application/json' } },
      'synthetic-token',
    ),
  ).resolves.toBe(response);

  const [address, init] = fetcher.mock.calls[0] ?? [];
  expect(address).toEqual(new URL('http://upstream.test/customers?page=2'));
  expect(init?.redirect).toBe('error');
  expect(new Headers(init?.headers).get('Authorization')).toBe(
    'Bearer synthetic-token',
  );
  expect(new Headers(init?.headers).get('Accept')).toBe('application/json');
  controller.abort();
  expect(init?.signal?.aborted).toBe(true);
});

it.each([
  [new DOMException('test', 'TimeoutError'), 504, 'upstream_timeout'],
  [new TypeError('internal upstream details'), 503, 'unavailable'],
] as const)(
  'normaliza una falla de transporte con estado %s',
  async (error, status, code) => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(error));
    const business = await backendRequest('/customers');
    expect(business.status).toBe(status);
    expect(await business.json()).toMatchObject({
      success: false,
      error: { code },
      meta: { request_id: business.headers.get('X-Request-Id') },
    });

    const oauth = await backendRequest('/auth/token', { method: 'POST' });
    expect(oauth.status).toBe(status);
    const body: unknown = await oauth.json();
    expect(body).toMatchObject({ error: code });
    expect(JSON.stringify(body)).not.toContain(error.message);
  },
);

it('convierte una falla de configuración en indisponibilidad', async () => {
  vi.mocked(privateConfiguration).mockImplementationOnce(() => {
    throw new Error('private configuration');
  });
  const response = await backendRequest('/customers');
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain('private configuration');
});

it('propaga las cabeceras de autenticación, reintento y correlación', async () => {
  const response = problem(401, 'Acceso requerido.', { retryAfter: 9 });
  expect(response.headers.get('WWW-Authenticate')).toBe('Bearer');
  expect(response.headers.get('Retry-After')).toBe('9');
  expect(response.headers.get('X-Request-Id')).toMatch(/^[a-f0-9]{32}$/);
  expect(await problem(500, 'Error interno.').json()).toMatchObject({
    error: { code: 'internal_error' },
  });
});
