import { afterEach, expect, it, vi } from 'vitest';
import { sessionPort } from '../../src/lib/modules/auth/infrastructure/session.server';
import { RequestProblem } from '../../src/lib/shared/problem';
import { actions } from '../../src/routes/login/+page.server';
import { eventFor } from './fixtures/request-event';

vi.mock(import('../../src/lib/server/configuration.ts'), () => ({
  privateConfiguration: () => ({
    apiUrl: 'http://backend:8000',
    timeoutMs: 5000,
    cookieSecure: 'auto' as const,
  }),
}));

afterEach(() => vi.restoreAllMocks());

const address = 'https://portal.test/login';

function formEvent(
  fields: Record<string, string>,
  origin = new URL(address).origin,
) {
  return eventFor(
    new Request(address, {
      method: 'POST',
      headers: { Origin: origin },
      body: new URLSearchParams(fields),
    }),
    '/login',
  );
}

async function submit(event: ReturnType<typeof formEvent>) {
  if (!actions.default) throw new Error('Falta la acción de inicio de sesión.');
  return actions.default(event);
}

it.each([
  [{}, 422],
  [{ username: ' x ', password: '' }, 422],
  [{ username: ' x ', password: 'x'.repeat(129) }, 422],
  [{ username: 'x'.repeat(65), password: 'test' }, 422],
] as const)(
  'rechaza credenciales ausentes o fuera de límites (%j)',
  async (fields, status) => {
    const issue = vi.spyOn(sessionPort, 'issue');
    expect(await submit(formEvent(fields))).toMatchObject({ status });
    expect(issue).not.toHaveBeenCalled();
  },
);

it('rechaza un envío desde un origen externo', async () => {
  const issue = vi.spyOn(sessionPort, 'issue');
  expect(await submit(formEvent({}, 'https://another.test'))).toMatchObject({
    status: 403,
  });
  expect(issue).not.toHaveBeenCalled();
});

it('guarda la sesión y redirige al directorio después de autenticar', async () => {
  const event = formEvent({ username: ' user ', password: ' spaced ' });
  const issue = vi.spyOn(sessionPort, 'issue').mockResolvedValue({
    access_token: 'synthetic-token',
    token_type: 'bearer',
    expires_in: 900,
  });
  await expect(submit(event)).rejects.toMatchObject({
    status: 303,
    location: '/',
  });
  expect(issue).toHaveBeenCalledWith('user', ' spaced ');
  expect(event.cookies.set).toHaveBeenCalledTimes(2);
});

it('propaga la espera del límite y conserva solo el usuario en la respuesta', async () => {
  const event = formEvent({ username: ' user ', password: ' secret ' });
  const deadline = Date.parse('2026-01-01T00:00:12Z');
  vi.spyOn(sessionPort, 'issue').mockRejectedValueOnce(
    new RequestProblem(429, {
      message: 'Espera.',
      errors: [],
      retryUntil: deadline,
    }),
  );
  expect(await submit(event)).toMatchObject({
    status: 429,
    data: { username: 'user', message: 'Espera.', retryUntil: deadline },
  });
  expect(event.setHeaders).toHaveBeenCalledWith({
    'Retry-After': new Date(deadline).toUTCString(),
  });
  expect(event.cookies.set).not.toHaveBeenCalled();
});

it('presenta invalid_grant como credenciales rechazadas aunque llegue con 401', async () => {
  const event = formEvent({ username: 'user', password: 'synthetic' });
  vi.spyOn(sessionPort, 'issue').mockRejectedValueOnce(
    new RequestProblem(401, {
      code: 'invalid_grant',
      message: 'Revisa tu usuario y contraseña.',
      errors: [],
    }),
  );
  expect(await submit(event)).toMatchObject({
    status: 400,
    data: { code: 'invalid_grant', username: 'user' },
  });
  expect(event.cookies.set).not.toHaveBeenCalled();
});

it('propaga fallas inesperadas para que las maneje SvelteKit', async () => {
  const failure = new Error('synthetic failure');
  vi.spyOn(sessionPort, 'issue').mockRejectedValueOnce(failure);
  await expect(
    submit(formEvent({ username: 'user', password: 'test' })),
  ).rejects.toBe(failure);
});
