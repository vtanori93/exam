import type { Cookies } from '@sveltejs/kit';
import { afterEach, expect, it, vi } from 'vitest';
import { backendRequest } from '../../src/lib/server/backend';
import { privateConfiguration } from '../../src/lib/server/configuration';
import { login } from '../../src/lib/modules/auth/application/commands';
import { identify } from '../../src/lib/modules/auth/application/queries';
import {
  forgetSession,
  sessionPort,
  storeSession,
} from '../../src/lib/modules/auth/infrastructure/session.server';
import { requireIdentity } from '../../src/lib/modules/auth/presentation/guard.server';

vi.mock(import('../../src/lib/server/backend.ts'), () => ({
  backendRequest: vi.fn(),
}));
vi.mock(import('../../src/lib/server/configuration.ts'), () => ({
  privateConfiguration: vi.fn(() => ({
    apiUrl: 'http://backend:8000',
    timeoutMs: 5000,
    cookieSecure: 'auto' as const,
  })),
}));

afterEach(() => vi.clearAllMocks());

const token = {
  access_token: 'synthetic',
  token_type: 'bearer',
  expires_in: 900,
} as const;
const identity = { id: 'synthetic-id', username: 'portal-user' };

function cookies() {
  return {
    get: vi.fn<Cookies['get']>(),
    getAll: vi.fn<Cookies['getAll']>(),
    parse: vi.fn<Cookies['parse']>(),
    set: vi.fn<Cookies['set']>(),
    delete: vi.fn<Cookies['delete']>(),
    serialize: vi.fn<Cookies['serialize']>(),
  };
}

it('envía credenciales por formulario OAuth y valida la identidad con el token', async () => {
  vi.mocked(backendRequest)
    .mockResolvedValueOnce(Response.json(token))
    .mockResolvedValueOnce(
      Response.json({
        success: true,
        data: identity,
        error: null,
        meta: {
          request_id: '0123456789abcdef0123456789abcdef',
          timestamp: '2026-01-01T00:00:00Z',
          trace_id: null,
          pagination: null,
        },
      }),
    );

  await expect(
    login(sessionPort, ' portal-user ', 'synthetic-pass'),
  ).resolves.toEqual(token);
  await expect(identify(sessionPort, token.access_token)).resolves.toEqual(
    identity,
  );
  expect(backendRequest).toHaveBeenNthCalledWith(1, '/auth/token', {
    method: 'POST',
    body: new URLSearchParams({
      username: 'portal-user',
      password: 'synthetic-pass',
    }),
  });
  expect(backendRequest).toHaveBeenNthCalledWith(
    2,
    '/auth/me',
    {},
    token.access_token,
  );
});

it.each([
  null,
  { ...token, access_token: null },
  { ...token, token_type: 'other' },
  { ...token, expires_in: '900' },
  { ...token, expires_in: 1.5 },
  { ...token, expires_in: 0 },
])('rechaza un token que incumple el contrato (%j)', async (payload) => {
  vi.mocked(backendRequest).mockResolvedValueOnce(Response.json(payload));
  await expect(
    sessionPort.issue('portal-user', 'synthetic'),
  ).rejects.toMatchObject({ status: 502 });
});

it.each([
  ['auto', 'http://portal.test', false],
  ['auto', 'https://portal.test', true],
  ['always', 'http://portal.test', true],
] as const)(
  'protege ambas cookies según configuración y protocolo (%s, %s)',
  (mode, address, secure) => {
    vi.mocked(privateConfiguration).mockReturnValueOnce({
      apiUrl: 'http://backend:8000',
      timeoutMs: 5000,
      cookieSecure: mode,
    });
    const jar = cookies();

    storeSession(jar, new URL(address), token);
    const options = { path: '/', httpOnly: true, sameSite: 'lax', secure };
    expect(jar.set).toHaveBeenNthCalledWith(
      1,
      'customer_session',
      'synthetic',
      {
        ...options,
        maxAge: 900,
      },
    );
    expect(jar.set).toHaveBeenNthCalledWith(2, 'customer_session_seen', '1', {
      ...options,
      maxAge: 87300,
    });

    forgetSession(jar);
    expect(jar.delete.mock.calls).toEqual([
      ['customer_session', { path: '/' }],
      ['customer_session_seen', { path: '/' }],
    ]);
  },
);

it('distingue identidad, sesión vencida y servicio indisponible', () => {
  expect(requireIdentity({ identity })).toBe(identity);
  expect(() => requireIdentity({ identity: null })).toThrow(
    expect.objectContaining({ status: 303, location: '/login' }),
  );
  expect(() =>
    requireIdentity({ identity: null, sessionExpired: true }),
  ).toThrow(
    expect.objectContaining({
      status: 303,
      location: '/login?session=expired',
    }),
  );
  expect(() =>
    requireIdentity({ identity: null, sessionUnavailable: true }),
  ).toThrow(expect.objectContaining({ status: 503 }));
});
