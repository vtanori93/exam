import { expect, it, vi } from 'vitest';
import { load as loadRoot } from '../../src/routes/+layout';
import { load as loadLogin } from '../../src/routes/login/+page.server';
import { privateConfiguration } from '../../src/lib/server/configuration';
import { eventFor } from './fixtures/request-event';

vi.mock('$app/env/private', () => ({
  FRONTEND_API_URL: 'http://backend.test:8000',
  FRONTEND_API_TIMEOUT_MS: 2200,
  FRONTEND_COOKIE_SECURE: 'always',
}));

function loginEvent(path = '/login') {
  return {
    ...eventFor(new Request('https://portal.test' + path), '/login'),
    parent: () => Promise.resolve({}),
    depends: vi.fn(),
    untrack: <T>(read: () => T) => read(),
  };
}

it('obtiene el idioma del servidor y aplica español ante un valor desconocido', async () => {
  const event = {
    ...loginEvent(),
    route: { id: '/login' as const },
    data: null,
  };
  event.fetch
    .mockResolvedValueOnce(new Response('en-MX'))
    .mockResolvedValueOnce(new Response('unknown'));
  await expect(loadRoot(event)).resolves.toEqual({ locale: 'en-MX' });
  await expect(loadRoot(event)).resolves.toEqual({ locale: 'es-MX' });
  expect(event.fetch.mock.calls).toEqual([
    ['/preferences/locale'],
    ['/preferences/locale'],
  ]);
});

it('distingue una visita nueva de la expiración y redirige al usuario autenticado', () => {
  const initial = loginEvent();
  expect(loadLogin(initial)).toEqual({ sessionExpired: false });
  initial.locals.sessionExpired = true;
  expect(loadLogin(initial)).toEqual({ sessionExpired: true });
  expect(loadLogin(loginEvent('/login?session=expired'))).toEqual({
    sessionExpired: true,
  });
  initial.locals.identity = { id: 'member', username: 'member@example.test' };
  expect(() => loadLogin(initial)).toThrow(
    expect.objectContaining({ status: 303, location: '/' }),
  );
});

it('lee URL, timeout y política de cookies desde la configuración privada', () => {
  expect(privateConfiguration()).toEqual({
    apiUrl: 'http://backend.test:8000',
    timeoutMs: 2200,
    cookieSecure: 'always',
  });
});
