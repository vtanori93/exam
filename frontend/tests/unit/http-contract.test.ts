import { afterEach, expect, it, vi } from 'vitest';
import { readResponse, retryDeadline } from '../../src/lib/shared/problem';

afterEach(() => vi.restoreAllMocks());

function isList(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

it('interpreta Retry-After en segundos y como fecha HTTP', () => {
  const now = Date.parse('2026-01-01T00:00:00Z');
  expect(retryDeadline('12', now)).toBe(now + 12000);
  expect(retryDeadline(new Date(now + 12000).toUTCString(), now)).toBe(
    now + 12000,
  );
  expect(retryDeadline('0', now)).toBeUndefined();
  expect(retryDeadline('sin fecha', now)).toBeUndefined();
});

it('rechaza respuestas de negocio sin envoltura válida', async () => {
  await expect(readResponse(Response.json([]), isList)).rejects.toMatchObject({
    status: 502,
  });
});

it('conserva el código OAuth sin tratarlo como una sesión vencida', async () => {
  const token = Response.json(
    { error: 'invalid_grant', error_description: 'Credenciales inválidas.' },
    { status: 400 },
  );
  await expect(readResponse(token, isList, 'oauth')).rejects.toMatchObject({
    status: 400,
    problem: {
      code: 'invalid_grant',
      message: 'Revisa tu usuario y contraseña.',
    },
  });
});

it('conserva errores de campo válidos, folio y plazo de reintento', async () => {
  const requestId = '0123456789abcdef0123456789abcdef';
  const start = Date.parse('2026-01-01T00:00:00Z');
  vi.spyOn(Date, 'now').mockReturnValue(start);
  const response = Response.json(
    {
      success: false,
      data: null,
      error: {
        code: 'rate_limited',
        message: 'Mensaje del servidor.',
        details: [
          { field: 'email', message: 'Revisa el correo.' },
          null,
          { field: 7, message: 'Campo inválido.' },
          { field: 'name', message: false },
        ],
      },
    },
    {
      status: 429,
      headers: { 'Retry-After': '12', 'X-Request-Id': requestId },
    },
  );
  await expect(readResponse(response, isList)).rejects.toMatchObject({
    status: 429,
    problem: {
      code: 'rate_limited',
      message: 'Espera 12 s antes de volver a intentar.',
      errors: [{ field: 'email', message: 'Revisa el correo.' }],
      requestId,
      retryUntil: start + 12000,
    },
  });
  expect(retryDeadline('12', start)).toBe(start + 12000);
});

it('normaliza transporte no JSON y descarta un folio con formato incorrecto', async () => {
  await expect(
    readResponse(
      new Response('<html>internal</html>', {
        status: 503,
        headers: { 'X-Request-Id': 'invalid-reference' },
      }),
      isList,
    ),
  ).rejects.toMatchObject({
    status: 503,
    problem: { message: 'No se pudo completar la solicitud.', errors: [] },
  });
  await expect(
    readResponse(
      new Response('invalid json', { status: 400 }),
      isList,
      'oauth',
    ),
  ).rejects.toMatchObject({ status: 400 });
});

it('acepta una respuesta OAuth válida sin envoltura de negocio', async () => {
  await expect(
    readResponse(Response.json([]), isList, 'oauth'),
  ).resolves.toEqual([]);
});
