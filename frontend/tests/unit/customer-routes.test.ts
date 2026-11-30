import { afterEach, expect, it, vi } from 'vitest';
import { load as loadLayout } from '../../src/routes/(protected)/+layout.server';
import { load as loadDirectory } from '../../src/routes/(protected)/+page.server';
import { load as loadCatalog } from '../../src/routes/(protected)/components/+page.server';
import { actions as createActions } from '../../src/routes/(protected)/customers/new/+page.server';
import { load as loadDetail } from '../../src/routes/(protected)/customers/[customer_id]/+layout.server';
import { actions as editActions } from '../../src/routes/(protected)/customers/[customer_id]/edit/+page.server';
import { eventFor } from './fixtures/request-event';
import * as transport from '../../src/lib/modules/customers/infrastructure/http';
import { actionProblem } from '../../src/lib/server/action';

const abortSignal: unknown = expect.any(AbortSignal);

const origin = 'https://portal.test';
const requestId = '0123456789abcdef0123456789abcdef';
const identity = { id: 'account-1', username: 'synthetic-user' };
const customer = {
  id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  name: 'Ana',
  email: 'ana@example.test',
  status: 'ACTIVE',
  created_at: '2026-01-01T00:00:00Z',
};
const pagination = {
  page: 1,
  page_size: 25,
  total_items: 1,
  total_pages: 1,
  has_next: false,
  has_previous: false,
};

afterEach(() => vi.restoreAllMocks());

function business(data: unknown, page: typeof pagination | null = null) {
  return Response.json({
    success: true,
    data,
    error: null,
    meta: {
      request_id: requestId,
      timestamp: customer.created_at,
      trace_id: null,
      pagination: page,
    },
  });
}

function directory(init?: RequestInit) {
  const event = eventFor(new Request(origin, init), '/(protected)');
  event.locals.identity = identity;
  return {
    ...event,
    parent: () => Promise.resolve({ identity, sessionRemainingMs: undefined }),
    depends: vi.fn(),
    untrack: <T>(read: () => T) => read(),
  };
}

function detail(init?: RequestInit) {
  const event = eventFor(
    new Request(origin + '/customers/' + customer.id, init),
    '/(protected)/customers/[customer_id]',
  );
  event.locals.identity = identity;
  return {
    ...event,
    params: { customer_id: customer.id },
    parent: () => Promise.resolve({ identity, sessionRemainingMs: undefined }),
    depends: vi.fn(),
    untrack: <T>(read: () => T) => read(),
  };
}

function form(fields: Record<string, string>, source = origin) {
  return {
    method: 'POST',
    headers: { Origin: source },
    body: new URLSearchParams(fields),
  };
}

function createEvent(init: RequestInit) {
  const event = eventFor(
    new Request(origin + '/customers/new', init),
    '/(protected)/customers/new',
  );
  event.locals.identity = identity;
  return event;
}

function editEvent(init: RequestInit) {
  const event = eventFor(
    new Request(origin + '/customers/' + customer.id + '/edit', init),
    '/(protected)/customers/[customer_id]/edit',
  );
  event.locals.identity = identity;
  return { ...event, params: { customer_id: customer.id } };
}

it('entrega la vigencia restante de una sesión y acota la ya vencida', async () => {
  const now = Date.parse(customer.created_at);
  vi.spyOn(Date, 'now').mockReturnValue(now);
  const event = directory();
  expect(await loadLayout(event)).toEqual({
    identity,
    sessionRemainingMs: undefined,
  });
  event.locals.sessionExpiresAt = now + 2000;
  expect(await loadLayout(event)).toEqual({
    identity,
    sessionRemainingMs: 2000,
  });
  event.locals.sessionExpiresAt = now - 1;
  expect(await loadLayout(event)).toEqual({ identity, sessionRemainingMs: 0 });
});

it('conserva la ruta anterior y protege su redirección al directorio', () => {
  const { locals } = eventFor(
    new Request(origin + '/components'),
    '/(protected)/components',
  );
  expect(() => loadCatalog({ locals })).toThrow(
    expect.objectContaining({ status: 303, location: '/login' }),
  );
  locals.identity = identity;
  expect(() => loadCatalog({ locals })).toThrow(
    expect.objectContaining({
      status: 308,
      location: '/',
    }),
  );
});

it('carga el primer listado y el detalle con la identidad ya verificada', async () => {
  const list = directory();
  list.fetch.mockResolvedValueOnce(business([customer], pagination));
  await expect(loadDirectory(list)).resolves.toEqual({
    customers: {
      value: { items: [customer], total: 1 },
      status: 0,
      retryUntil: undefined,
    },
  });
  expect(list.fetch).toHaveBeenCalledWith('/api/customers', {
    signal: abortSignal,
  });

  const record = detail();
  record.fetch.mockResolvedValueOnce(business(customer));
  await expect(loadDetail(record)).resolves.toEqual({ customer });
  expect(record.fetch).toHaveBeenCalledWith('/api/customers/' + customer.id, {
    signal: abortSignal,
  });
});

it.each([directory, detail])(
  'elimina ambas cookies si vence una sesión durante la carga',
  async (makeEvent) => {
    const event = makeEvent();
    event.fetch.mockResolvedValueOnce(new Response(null, { status: 401 }));
    const result =
      'customer_id' in event.params
        ? loadDetail({
            ...detail(),
            fetch: event.fetch,
            cookies: event.cookies,
          })
        : loadDirectory({
            ...directory(),
            fetch: event.fetch,
            cookies: event.cookies,
          });
    await expect(result).rejects.toMatchObject({
      status: 303,
      location: '/login?session=expired',
    });
    expect(event.cookies.delete.mock.calls).toEqual([
      ['customer_session', { path: '/' }],
      ['customer_session_seen', { path: '/' }],
    ]);
  },
);

it('conserva el plazo de reintento y el folio en un error del detalle', async () => {
  const warning = vi.spyOn(console, 'warn');
  const now = Date.parse(customer.created_at);
  vi.spyOn(Date, 'now').mockReturnValue(now);
  const event = detail();
  event.fetch.mockResolvedValueOnce(
    new Response(null, {
      status: 429,
      headers: { 'Retry-After': '9', 'X-Request-Id': requestId },
    }),
  );
  await expect(loadDetail(event)).rejects.toMatchObject({
    status: 429,
    body: { requestId, retryUntil: now + 9000 },
  });
  expect(event.setHeaders).toHaveBeenCalledWith({
    'Retry-After': new Date(now + 9000).toUTCString(),
  });
  expect(warning).not.toHaveBeenCalled();
});

it('distingue un recurso inexistente de un error de transporte', async () => {
  const missing = detail();
  missing.fetch.mockResolvedValueOnce(new Response(null, { status: 404 }));
  await expect(loadDetail(missing)).rejects.toMatchObject({
    status: 404,
    body: { message: 'No se pudo completar la solicitud.' },
  });
  expect(missing.setHeaders).not.toHaveBeenCalled();

  const failure = new TypeError('synthetic disconnect');
  missing.fetch.mockRejectedValue(failure);
  await expect(loadDetail(missing)).rejects.toMatchObject({
    status: 503,
    body: { message: 'No se pudo conectar con el servicio.' },
  });
  const list = directory();
  list.fetch.mockRejectedValue(failure);
  await expect(loadDirectory(list)).resolves.toMatchObject({
    customers: { status: 503, value: { items: [], total: 0 } },
  });
  list.fetch.mockResolvedValueOnce(new Response(null, { status: 403 }));
  await expect(loadDirectory(list)).resolves.toMatchObject({
    customers: { status: 403 },
  });
});

it('distingue errores inesperados del directorio, el detalle y las acciones', async () => {
  const diagnostic = new Error('Falla sintética inesperada');
  vi.spyOn(transport, 'customerApi').mockImplementation(() => {
    throw diagnostic;
  });
  await expect(loadDirectory(directory())).resolves.toEqual({
    customers: {
      value: { items: [], total: 0 },
      status: 503,
      retryUntil: undefined,
    },
  });
  await expect(loadDetail(detail())).rejects.toBe(diagnostic);
  expect(() => actionProblem(diagnostic, {}, directory())).toThrow(diagnostic);
});

it('recorta los datos de alta y conserva los campos rechazados por el servidor', async () => {
  const submit = createActions.default;
  if (!submit) throw new Error('Falta la acción de alta.');
  const data = { name: ' Ana ', email: ' ana@example.test ' };
  const fields = { ...data, confirmed: 'true' };
  const event = createEvent(form(fields));
  event.fetch.mockResolvedValueOnce(business(customer));
  await expect(submit(event)).rejects.toMatchObject({
    status: 303,
    location: '/',
  });
  expect(event.cookies.set).toHaveBeenCalledWith('customer_created', '1', {
    path: '/',
    maxAge: 60,
  });
  expect(event.fetch).toHaveBeenCalledWith('/api/customers', {
    method: 'POST',
    body: JSON.stringify({ name: customer.name, email: customer.email }),
    headers: { 'Content-Type': 'application/json', Origin: origin },
    signal: abortSignal,
  });

  const duplicate = createEvent(form(fields));
  duplicate.fetch.mockResolvedValueOnce(
    Response.json(
      {
        success: false,
        data: null,
        error: {
          code: 'conflict',
          message: 'Correo duplicado.',
          details: [{ field: 'email', message: 'Correo duplicado.' }],
        },
      },
      { status: 409 },
    ),
  );
  await expect(submit(duplicate)).resolves.toMatchObject({
    status: 409,
    data: {
      ...data,
      success: false,
      errors: [{ field: 'email', message: 'Correo duplicado.' }],
    },
  });
  expect(duplicate.cookies.set).not.toHaveBeenCalled();
});

it('exige confirmación para guardar y consume el aviso en el directorio', async () => {
  const incomplete = createEvent(form({ name: 'Ana', email: customer.email }));
  await expect(createActions.default?.(incomplete)).resolves.toMatchObject({
    status: 422,
    data: { name: 'Ana', email: customer.email },
  });
  expect(incomplete.fetch).not.toHaveBeenCalled();
  const list = directory();
  list.cookies.get.mockReturnValueOnce('1');
  list.fetch.mockResolvedValueOnce(business([customer], pagination));
  await expect(loadDirectory(list)).resolves.toMatchObject({ created: true });
  expect(list.cookies.delete).toHaveBeenCalledWith('customer_created', {
    path: '/',
  });
});

it.each([
  [{ confirmed: '', status: 'ACTIVE' }, origin, 422],
  [{ confirmed: 'true', status: 'INVALID' }, origin, 422],
  [{ confirmed: 'true', status: 'ACTIVE' }, 'https://outside.test', 403],
] as const)(
  'valida confirmación, estado y origen antes de escribir',
  async (fields, source, status) => {
    const submit = editActions.default;
    if (!submit) throw new Error('Falta la acción de estado.');
    const event = editEvent(form(fields, source));
    await expect(submit(event)).resolves.toMatchObject({ status });
    expect(event.fetch).not.toHaveBeenCalled();
  },
);

it('envía cambios de estado confirmados y propaga fallas de escritura', async () => {
  const submit = editActions.default;
  if (!submit) throw new Error('Falta la acción de estado.');
  const fields = { confirmed: 'true', status: 'BLOCKED' };
  const event = editEvent(form(fields));
  event.fetch.mockResolvedValueOnce(
    business({ ...customer, status: 'BLOCKED' }),
  );
  await expect(submit(event)).resolves.toMatchObject({ success: true });
  expect(event.fetch).toHaveBeenCalledWith(
    `/api/customers/${customer.id}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status: 'BLOCKED' }),
      headers: { 'Content-Type': 'application/json', Origin: origin },
      signal: abortSignal,
    },
  );

  const expired = editEvent(form(fields));
  expired.fetch.mockResolvedValueOnce(new Response(null, { status: 401 }));
  await expect(submit(expired)).rejects.toMatchObject({
    status: 303,
    location: '/login?session=expired',
  });
  expect(expired.cookies.delete).toHaveBeenCalledTimes(2);

  const failure = new TypeError('synthetic transport failure');
  const broken = editEvent(form(fields));
  broken.fetch.mockRejectedValueOnce(failure);
  await expect(submit(broken)).resolves.toMatchObject({
    status: 503,
    data: { success: false, code: 'unavailable' },
  });
  expect(broken.fetch).toHaveBeenCalledOnce();

  const rejected = createEvent(form({}, 'https://outside.test'));
  const create = createActions.default;
  if (!create) throw new Error('Falta la acción de alta.');
  await expect(create(rejected)).resolves.toMatchObject({ status: 403 });
  expect(rejected.fetch).not.toHaveBeenCalled();
});
