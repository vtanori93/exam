import { flushSync, mount, unmount } from 'svelte';
import { enhance, type SubmitFunction } from '$app/forms';
import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
import { match } from '$app/paths';
import { page, userEvent } from 'vitest/browser';
import { afterEach, expect, it, vi } from 'vitest';
import { writable } from 'svelte/store';
import RouteView from '../unit/fixtures/RouteView.svelte';
import type { View } from '../unit/fixtures/route-view';
import type { Customer } from '../../src/lib/modules/customers/domain/customer';
import { watchCustomerChanges } from '../../src/lib/modules/customers/infrastructure/events';

vi.mock('$app/forms', () => ({ enhance: vi.fn() }));
vi.mock('$app/navigation', () => ({
  afterNavigate: vi.fn(),
  beforeNavigate: vi.fn(),
  goto: vi.fn(),
}));
vi.mock(import('$app/paths'), async (original) => ({
  ...(await original()),
  match: vi.fn(),
}));
vi.mock('$app/state', () => ({
  page: {
    route: { id: '/(protected)/customers/[customer_id]' },
    status: 404,
    url: new URL(location.href),
  },
}));
vi.mock('../../src/lib/modules/customers/infrastructure/events', () => ({
  watchCustomerChanges: vi.fn(() => () => {}),
}));

let view: ReturnType<typeof RouteView> | undefined;
const updates = writable<View | null>(null);

afterEach(async () => {
  if (view) await unmount(view);
  view = undefined;
  vi.restoreAllMocks();
  vi.mocked(enhance).mockClear();
  vi.mocked(goto).mockReset();
  vi.mocked(match).mockReset();
  vi.mocked(afterNavigate).mockClear();
  vi.mocked(beforeNavigate).mockClear();
  vi.mocked(watchCustomerChanges).mockClear();
  updates.set(null);
});

function open(route: View) {
  view = mount(RouteView, {
    target: document.body,
    props: { view: route, updates },
  });
}

function login(retryUntil?: number, sessionExpired = false) {
  open({
    name: 'login',
    props: {
      params: {},
      data: { sessionExpired, locale: 'es-MX' },
      form: retryUntil ? { username: '', retryUntil } : null,
    },
  });
}

// La acción usa un formulario real y recibe el resultado que entregaría SvelteKit.
function action() {
  const [formElement, submit] = vi.mocked(enhance).mock.calls[0] ?? [];
  if (!formElement || !submit)
    throw new Error('Falta la acción de formulario.');
  const cancel = vi.fn();
  const input: Parameters<SubmitFunction>[0] = {
    action: new URL('/login', location.origin),
    formData: new FormData(formElement),
    formElement,
    cancel,
    controller: new AbortController(),
    submitter: null,
  };
  return { input, submit, cancel };
}

it('permite ver y ocultar la contraseña con una etiqueta accesible', async () => {
  await page.viewport(1280, 720);
  login(undefined, true);
  const notice = page.getByRole('dialog', { name: 'Sesión vencida' });
  await expect
    .element(
      notice.getByText('Tu sesión terminó. Ingresa de nuevo para continuar.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await notice.getByRole('button', { name: 'Cerrar' }).click();
  await expect
    .element(page.getByRole('textbox', { name: 'Usuario' }))
    .toHaveFocus();
  const field = page.getByPlaceholder('Tu contraseña');
  await field.fill('synthetic-password');
  await expect.element(field).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
  await expect.element(field).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Ocultar contraseña' }).click();
  await expect.element(field).toHaveAttribute('type', 'password');
  await expect.element(field).toHaveValue('synthetic-password');
});

it('cambia el idioma desde el selector con el teclado y conserva el foco', async () => {
  login();
  const languages = page.getByRole('combobox', { name: 'Idioma' });
  await languages.click();
  await expect.element(languages).toHaveAttribute('aria-expanded', 'true');
  await userEvent.keyboard('{End}{Enter}');
  await expect
    .element(page.getByRole('heading', { name: 'Sign in' }))
    .toBeVisible();
  await expect
    .element(page.getByRole('combobox', { name: 'Language' }))
    .toHaveFocus();
  expect(document.documentElement.lang).toBe('en-MX');
  expect(document.cookie).toContain('portal_locale=en-MX');
});

it('conserva foco al soltar el indicador de actividad y registra navegación de cliente', async () => {
  const response = Promise.withResolvers<Response>();
  const transport = vi
    .spyOn(window, 'fetch')
    .mockImplementation((input) =>
      input === '/api/customers'
        ? response.promise
        : Promise.resolve(new Response(null, { status: 204 })),
    );
  login();
  const username = page.getByRole('textbox', { name: 'Usuario' });
  await username.fill('member@example.test');
  const [navigation] = vi.mocked(afterNavigate).mock.calls[0] ?? [];
  if (!navigation) throw new Error('Falta el observador de navegación.');
  const transition = {
    from: null,
    to: null,
    shallow: false,
    willUnload: false,
    complete: Promise.resolve(),
  } as const;
  navigation({ ...transition, type: 'enter' });
  navigation({ ...transition, type: 'goto' });
  const pending = fetch('/api/customers');
  flushSync();
  await expect.element(page.getByRole('progressbar')).toBeVisible();
  expect(document.querySelector('.page-content')?.hasAttribute('inert')).toBe(
    true,
  );
  response.resolve(new Response(null, { status: 204 }));
  await pending;
  await expect.element(username).toHaveFocus();
  expect(
    transport.mock.calls.some(
      ([, init]) =>
        typeof init?.body === 'string' &&
        init.body.includes('navigation_client'),
    ),
  ).toBe(true);
});

it('marca los campos inválidos y devuelve el foco al primero al cerrar el diálogo', async () => {
  login();
  await expect
    .element(page.getByRole('button', { name: 'Ingresar' }))
    .toBeVisible();
  const { input, submit, cancel } = action();
  const invalid = submit(input);
  const dialog = page.getByRole('alertdialog');
  await expect
    .element(dialog.getByRole('heading', { name: 'Revisa el formulario' }))
    .toBeVisible();
  expect(cancel).toHaveBeenCalledOnce();
  await dialog.getByRole('button', { name: 'Cerrar' }).click();
  await invalid;
  const username = page.getByRole('textbox', { name: 'Usuario' });
  await expect.element(username).toHaveFocus();
  await expect.element(username).toHaveAttribute('aria-invalid', 'true');
  await username.fill('test@example.com');
  await expect.element(username).not.toHaveAttribute('aria-invalid');
});

it.each([
  { type: 'failure', status: 401, location: '/login', data: {} },
  {
    type: 'failure',
    status: 429,
    location: '/login',
    data: { requestId: 'request-test', retryUntil: Date.now() + 30_000 },
  },
  {
    type: 'error',
    error: { status: 503, message: 'Synthetic private detail' },
  },
] as const)(
  'serializa envíos y descarta la contraseña tras un resultado $type',
  async (result) => {
    login();
    await page
      .getByRole('textbox', { name: 'Usuario' })
      .fill('test@example.com');
    const password = page.getByPlaceholder('Tu contraseña');
    await password.fill('synthetic-password');
    const { input, submit, cancel } = action();
    const finish = await submit(input);
    if (!finish) throw new Error('Falta el resultado del envío.');
    await submit(input);
    expect(cancel).toHaveBeenCalledOnce();
    const update = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const done = finish({ ...input, result, update });
    const dialog = page.getByRole('alertdialog');
    await expect.element(dialog).toBeVisible();
    expect(dialog.element().textContent).not.toContain(
      'Synthetic private detail',
    );
    await dialog.getByRole('button', { name: 'Cerrar' }).click();
    await done;
    await expect.element(password).toHaveValue('');
    expect(update).toHaveBeenCalledTimes(result.type === 'failure' ? 1 : 0);
  },
);

it('cancela el envío durante Retry-After', async () => {
  login(Date.now() + 30_000);
  await expect
    .element(page.getByRole('heading', { name: 'Iniciar sesión' }))
    .toBeVisible();
  const { input, submit, cancel } = action();
  expect(await submit(input)).toBeUndefined();
  expect(cancel).toHaveBeenCalledOnce();
});

const customer = {
  id: 'synthetic-customer',
  email: 'test@example.com',
  name: 'Ana',
  status: 'PENDING',
  created_at: '2026-01-01T00:00:00Z',
} as const;
const session = {
  identity: { id: 'synthetic-user', username: 'test@example.com' },
  locale: 'es-MX',
  sessionRemainingMs: undefined,
} as const;

it('prioriza el resultado del formulario cuando también venció la sesión', async () => {
  open({
    name: 'login',
    props: {
      params: {},
      data: { sessionExpired: true, locale: 'es-MX' },
      form: {
        username: 'test@example.com',
        message: 'Revisa tus credenciales.',
      },
    },
  });
  const notice = page.getByRole('alertdialog');
  await expect
    .element(notice.getByText('Revisa tus credenciales.'))
    .toBeVisible();
  expect(
    page.getByRole('dialog', { name: 'Sesión vencida' }).elements(),
  ).toHaveLength(0);
});

it.each(['create', 'edit'] as const)(
  'presenta los detalles de un formulario %s tras una carga completa',
  async (name) => {
    const form = {
      message: 'Revisa los datos.',
      errors: [
        {
          field: name === 'create' ? 'email' : 'status',
          message: 'Corrige este valor.',
        },
      ],
    };
    if (name === 'create')
      open({ name, props: { data: session, params: {}, form } });
    else
      open({
        name,
        props: {
          data: { ...session, customer },
          params: { customer_id: customer.id },
          form,
        },
      });
    const notice = page.getByRole('alertdialog');
    await expect.element(notice.getByText('Corrige este valor.')).toBeVisible();
    await notice.getByRole('button', { name: 'Cerrar' }).click();
  },
);

it('muestra el detalle en modo de consulta y enlaza a su página de edición', async () => {
  open({
    name: 'detail',
    props: {
      data: { ...session, customer },
      params: { customer_id: customer.id },
    },
  });
  await expect
    .element(page.getByRole('heading', { name: customer.name }))
    .toBeVisible();
  await expect
    .element(page.getByRole('link', { name: 'Editar estado' }))
    .toHaveAttribute('href', '/customers/synthetic-customer/edit');
  expect(page.getByRole('radio').elements()).toHaveLength(0);
});

it('distingue cancelar y confirmar un cambio en el formulario de estado', async () => {
  open({
    name: 'edit',
    props: {
      data: { ...session, customer },
      form: null,
      params: { customer_id: customer.id },
    },
  });
  await page.getByRole('radio', { name: 'Activo' }).click();
  const dialog = page.getByRole('dialog', {
    name: '¿Guardar el nuevo estado?',
  });
  const first = action();
  const cancelled = first.submit(first.input);
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  expect(await cancelled).toBeUndefined();
  expect(first.cancel).toHaveBeenCalledOnce();
  expect(first.input.formData.has('confirmed')).toBe(false);

  const second = action();
  second.input.submitter = second.input.formElement.querySelector(
    'button:not([type]), button[type="submit"]',
  );
  second.input.submitter?.focus();
  const accepted = second.submit(second.input);
  await dialog.getByRole('button', { name: 'Confirmar cambio' }).click();
  const finish = await accepted;
  if (!finish) throw new Error('Falta el resultado del envío confirmado.');
  expect(second.input.formData.get('confirmed')).toBe('true');
  expect(second.input.formData.get('status')).toBe('ACTIVE');
  const update = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const done = finish({
    ...second.input,
    result: {
      type: 'success',
      status: 200,
      location: '/customers/synthetic-customer/edit',
      data: { message: 'Estado actualizado.' },
    },
    update,
  });
  const success = page.getByRole('dialog', { name: 'Operación completada' });
  await expect.element(success.getByText('Estado actualizado.')).toBeVisible();
  await success.getByRole('button', { name: 'Cerrar' }).click();
  await done;
  expect(update).toHaveBeenCalledWith({ reset: false });
  await expect
    .element(page.getByRole('button', { name: 'Guardar estado' }))
    .toHaveFocus();
});

function directoryRoute(status = 0, retryUntil?: number, total = 51) {
  return {
    name: 'customers',
    props: {
      data: {
        ...session,
        customers: {
          value: {
            items: status || !total ? [] : [customer],
            total: status ? 0 : total,
          },
          status,
          retryUntil,
        },
      },
      form: null,
      params: {},
    },
  } satisfies View;
}

function directory(status = 0, retryUntil?: number, total = 51) {
  open(directoryRoute(status, retryUntil, total));
}

it('reinicia la página al buscar y sustituye la tabla por el estado vacío de la consulta', async () => {
  let request: URL | undefined;
  vi.spyOn(window, 'fetch').mockImplementation((input) => {
    const url = new URL(
      input instanceof Request ? input.url : input,
      location.origin,
    );
    if (url.pathname !== '/api/customers')
      return Promise.resolve(new Response(null, { status: 204 }));
    request = url;
    const secondPage = url.searchParams.get('page') === '2';
    const total = url.searchParams.has('search') ? 0 : 51;
    return Promise.resolve(
      Response.json({
        success: true,
        data: total ? [customer] : [],
        error: null,
        meta: {
          request_id: 'a'.repeat(32),
          trace_id: null,
          timestamp: customer.created_at,
          pagination: {
            page: secondPage ? 2 : 1,
            page_size: 25,
            total_items: total,
            total_pages: total ? 3 : 0,
            has_next: total > 0,
            has_previous: secondPage,
          },
        },
      }),
    );
  });
  directory();
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await expect
    .element(page.getByRole('button', { name: 'Página 2', exact: true }))
    .toHaveAttribute('aria-current', 'page');
  expect(request?.search).toBe('?page=2');
  await page.getByRole('button', { name: 'Anterior', exact: true }).click();
  await expect
    .element(page.getByRole('button', { name: 'Página 1', exact: true }))
    .toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await expect
    .element(page.getByRole('button', { name: 'Página 2', exact: true }))
    .toHaveAttribute('aria-current', 'page');
  await page
    .getByRole('searchbox', { name: 'Buscar' })
    .fill('Sin coincidencia');
  await expect
    .element(page.getByRole('status'))
    .toHaveTextContent('No se encontraron coincidencias.');
  expect(request?.searchParams.get('search')).toBe('Sin coincidencia');
  expect(request?.searchParams.has('page')).toBe(false);
  expect(
    page.getByRole('searchbox', { name: 'Buscar' }).elements(),
  ).toHaveLength(0);
  expect(
    page.getByRole('navigation', { name: 'Paginación' }).elements(),
  ).toHaveLength(0);
});

it('redirige al login cuando vence la sesión al abrir el directorio', async () => {
  directory(401);
  await vi.waitFor(() =>
    expect(goto).toHaveBeenCalledWith('/login?session=expired', {
      replaceState: true,
    }),
  );
});

function directoryReply(url: URL, items: Customer[] = [customer], total = 1) {
  const number = Number(url.searchParams.get('page') ?? 1);
  const size = Number(url.searchParams.get('page_size') ?? 25);
  const pages = Math.ceil(total / size);
  return Response.json({
    success: true,
    data: items,
    error: null,
    meta: {
      request_id: 'a'.repeat(32),
      trace_id: null,
      timestamp: customer.created_at,
      pagination: {
        page: number,
        page_size: size,
        total_items: total,
        total_pages: pages,
        has_next: number < pages,
        has_previous: number > 1 && pages > 0,
      },
    },
  });
}

function directoryTransport(
  respond: (
    url: URL,
    signal: AbortSignal | null | undefined,
  ) => Promise<Response>,
) {
  return vi.spyOn(window, 'fetch').mockImplementation((input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : input,
      location.origin,
    );
    return url.pathname === '/api/customers'
      ? respond(url, init?.signal)
      : Promise.resolve(new Response(null, { status: 204 }));
  });
}

function refreshDirectory() {
  const [refresh] = vi.mocked(watchCustomerChanges).mock.calls[0] ?? [];
  if (!refresh) throw new Error('Falta el observador del directorio.');
  refresh();
}

it('oculta los controles cuando no hay clientes y los restaura al recibir el primero', async () => {
  directoryTransport((url) => Promise.resolve(directoryReply(url)));
  directory(0, undefined, 0);
  await expect
    .element(page.getByRole('status'))
    .toHaveTextContent('No hay clientes para mostrar.');
  expect(page.getByRole('table').elements()).toHaveLength(0);
  expect(
    page.getByRole('searchbox', { name: 'Buscar' }).elements(),
  ).toHaveLength(0);
  expect(
    page.getByRole('navigation', { name: 'Paginación' }).elements(),
  ).toHaveLength(0);

  refreshDirectory();
  await expect.element(page.getByRole('table')).toBeVisible();
  await expect
    .element(page.getByRole('searchbox', { name: 'Buscar' }))
    .toBeVisible();
  await expect
    .element(page.getByRole('navigation', { name: 'Paginación' }))
    .toBeVisible();
});

it('aplica el filtro y el tamaño de página y distingue una página fuera de rango', async () => {
  const respond = vi.fn((url: URL) =>
    Promise.resolve(
      url.searchParams.has('page')
        ? directoryReply(url, [], 1)
        : directoryReply(url, [customer], 400),
    ),
  );
  directoryTransport(respond);
  directory(0, undefined, 400);
  const state = page.getByRole('combobox', { name: 'Estado', exact: true });
  await state.click();
  await page.getByRole('option', { name: 'Activos' }).click();
  await vi.waitFor(() =>
    expect(respond.mock.calls.at(-1)?.[0].search).toBe('?status=ACTIVE'),
  );
  await page.getByRole('combobox', { name: 'Clientes por página' }).click();
  await page.getByRole('option', { name: '50', exact: true }).click();
  await expect
    .element(page.getByRole('button', { name: 'Página 1', exact: true }))
    .toHaveAttribute('aria-current', 'page');
  expect(respond.mock.calls.at(-1)?.[0].search).toBe(
    '?status=ACTIVE&page_size=50',
  );
  await page.getByRole('button', { name: 'Última página' }).click();
  await expect
    .element(page.getByRole('status'))
    .toHaveTextContent('Esta página ya no está disponible.');
  await page.getByRole('button', { name: 'Ir a la primera página' }).click();
  await expect
    .element(page.getByRole('button', { name: 'Página 1', exact: true }))
    .toHaveAttribute('aria-current', 'page');
});

it('respeta Retry-After y permite reintentar una vez vencido el límite', async () => {
  const respond = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { 'Retry-After': '60' } }),
    )
    .mockImplementation((url: URL) => Promise.resolve(directoryReply(url)));
  directoryTransport(respond);
  directory();
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
  const dialog = page.getByRole('alertdialog');
  await expect
    .element(dialog.getByText('Espera 60 s antes de volver a intentar.'))
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Cerrar' }).click();
  refreshDirectory();
  await page.getByRole('button', { name: 'Reintentar consulta' }).click();
  await expect.element(dialog).toBeVisible();
  expect(respond).toHaveBeenCalledOnce();
  await dialog.getByRole('button', { name: 'Cerrar' }).click();
  const now = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(now + 61_000);
  await page.getByRole('button', { name: 'Reintentar consulta' }).click();
  await expect
    .element(page.getByRole('link', { name: 'Ver detalle de Ana' }))
    .toBeVisible();
  expect(respond).toHaveBeenCalledTimes(2);
});

it('reemplaza una consulta obsoleta y reconcilia cambios en segundo plano sin vaciar la tabla', async () => {
  const pending = Promise.withResolvers<Response>();
  let obsolete: AbortSignal | null | undefined;
  const respond = vi.fn((url: URL, signal: AbortSignal | null | undefined) => {
    if (url.searchParams.get('search') === 'Ana') {
      obsolete = signal;
      return pending.promise;
    }
    return Promise.resolve(directoryReply(url));
  });
  directoryTransport(respond);
  directory();
  const search = page.getByRole('searchbox', { name: 'Buscar' });
  await search.fill('Ana');
  await vi.waitFor(() => expect(respond).toHaveBeenCalledOnce());
  refreshDirectory();
  expect(respond).toHaveBeenCalledOnce();
  const input = search.element();
  if (!(input instanceof HTMLInputElement))
    throw new Error('Falta el campo de búsqueda.');
  input.value = 'Sam';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await vi.waitFor(() => expect(obsolete?.aborted).toBe(true));
  pending.resolve(new Response(null, { status: 503 }));
  await expect
    .element(page.getByRole('link', { name: 'Ver detalle de Ana' }))
    .toBeVisible();
  respond.mockResolvedValueOnce(new Response(null, { status: 403 }));
  refreshDirectory();
  await vi.waitFor(() => expect(respond).toHaveBeenCalledTimes(3));
  await expect
    .element(page.getByRole('link', { name: 'Ver detalle de Ana' }))
    .toBeVisible();
  respond.mockResolvedValueOnce(
    directoryReply(new URL('/api/customers', location.origin), [], 0),
  );
  refreshDirectory();
  await expect
    .element(page.getByText('No se encontraron coincidencias.'))
    .toBeVisible();
  respond.mockResolvedValueOnce(new Response(null, { status: 401 }));
  refreshDirectory();
  await vi.waitFor(() =>
    expect(goto).toHaveBeenCalledWith('/login?session=expired', {
      replaceState: true,
    }),
  );
});

it('conserva un alta pendiente y presenta los errores de campo devueltos por el servidor', async () => {
  open({ name: 'create', props: { data: session, params: {}, form: null } });
  await page.getByPlaceholder('Ej. Ana Pérez').fill('Ana');
  await page.getByPlaceholder('Ej. ana@example.com').fill('ana@example.test');
  const { input, submit } = action();
  const accepted = submit(input);
  const confirm = page.getByRole('dialog', {
    name: '¿Registrar este cliente?',
  });
  await expect.element(confirm.getByText('ana@example.test')).toBeVisible();
  await confirm.getByRole('button', { name: 'Confirmar registro' }).click();
  const finish = await accepted;
  if (!finish) throw new Error('Falta el resultado del alta.');
  expect(input.formData.get('confirmed')).toBe('true');
  await expect
    .element(page.getByRole('button', { name: 'Registrando…' }))
    .toBeDisabled();
  const update = vi.fn<() => Promise<void>>().mockImplementation(() => {
    const next: View = {
      name: 'create',
      props: {
        data: session,
        params: {},
        form: {
          name: 'Ana',
          email: 'ana@example.test',
          success: false,
          errors: [
            { field: 'name', message: 'Revisa el nombre.' },
            { field: 'email', message: 'Correo duplicado.' },
          ],
        },
      },
    };
    updates.set(next);
    return Promise.resolve();
  });
  const result = finish({
    ...input,
    result: {
      type: 'failure',
      status: 409,
      location: '/',
      data: {
        requestId: 'synthetic-id',
        errors: [
          { field: 'name', message: 'Revisa el nombre.' },
          { field: 'email', message: 'Correo duplicado.' },
          { field: '', message: 'Verifica el registro.' },
        ],
      },
    },
    update,
  });
  const dialog = page.getByRole('alertdialog');
  await expect
    .element(dialog.getByText('Correo duplicado.', { exact: true }))
    .toBeVisible();
  await userEvent.keyboard('{Escape}');
  await result;
  expect(update).toHaveBeenCalledWith({ reset: true });
  await expect
    .element(page.getByRole('button', { name: 'Registrar cliente' }))
    .toBeEnabled();
  await expect
    .element(page.getByPlaceholder('Ej. ana@example.com'))
    .toHaveAttribute('aria-invalid', 'true');
});

it('actualiza el estado desde la tabla y descarta un listado anterior al guardado', async () => {
  const stale = Promise.withResolvers<Response>();
  const respond = vi
    .fn((url: URL) =>
      Promise.resolve(directoryReply(url, [{ ...customer, status: 'ACTIVE' }])),
    )
    .mockReturnValueOnce(stale.promise);
  directoryTransport(respond);
  directory(0, undefined, 1);
  const selector = page.getByRole('combobox', { name: 'Nuevo estado de Ana' });
  const save = page.getByRole('button', { name: 'Aplicar estado de Ana' });
  await expect.element(selector).toHaveValue('PENDING');
  await expect.element(save).toBeDisabled();
  await selector.selectOptions('ACTIVE');
  await expect.element(save).toBeEnabled();
  await selector.selectOptions('PENDING');
  await expect.element(save).toBeDisabled();
  await selector.selectOptions('ACTIVE');
  refreshDirectory();

  const { input, submit } = action();
  input.submitter = input.formElement.querySelector('button[type="submit"]');
  const accepted = submit(input);
  const dialog = page.getByRole('dialog', {
    name: '¿Guardar el nuevo estado?',
  });
  await dialog.getByRole('button', { name: 'Confirmar cambio' }).click();
  const finish = await accepted;
  if (!finish) throw new Error('Falta el resultado del cambio de estado.');
  expect(input.formData.get('status')).toBe('ACTIVE');
  expect(input.formData.get('confirmed')).toBe('true');
  const update = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const result = finish({
    ...input,
    result: {
      type: 'success',
      status: 200,
      location: '/',
    },
    update,
  });
  await vi.waitFor(() => expect(respond).toHaveBeenCalledTimes(2));
  stale.resolve(directoryReply(new URL('/api/customers', location.href)));
  await result;
  expect(update).not.toHaveBeenCalled();
  await expect.element(selector).toHaveValue('ACTIVE');
  await expect.element(save).toBeDisabled();
  await vi.waitFor(() =>
    expect(document.querySelector('tr .badge')?.textContent).toBe('Activo'),
  );
});

it('presenta en el directorio la confirmación del alta', async () => {
  const route = directoryRoute(0, undefined, 1);
  open({
    ...route,
    props: { ...route.props, data: { ...route.props.data, created: true } },
  });
  const notice = page.getByRole('dialog', { name: 'Operación completada' });
  await expect.element(notice.getByText('Cliente registrado.')).toBeVisible();
  await notice.getByRole('button', { name: 'Cerrar' }).click();
  await expect.element(page.getByRole('table')).toBeVisible();
});

it('recupera el foco después de cerrar la navegación móvil', async () => {
  await page.viewport(390, 844);
  directory(0, undefined, 0);
  const navigation = page.getByRole('button', { name: 'Abrir navegación' });
  await navigation.click();
  const dialog = page.getByRole('dialog', { name: 'Navegación principal' });
  await expect.element(dialog).toBeVisible();
  expect(dialog.element().querySelector('a[href$="/docs"]')).toBeNull();
  await dialog.getByRole('button', { name: 'Cerrar navegación' }).click();
  await expect.element(navigation).toHaveAttribute('aria-expanded', 'false');
  await expect.element(navigation).toHaveFocus();
  await navigation.click();
  window.dispatchEvent(new Event('resize'));
  await expect.element(dialog).toBeVisible();
  await page.viewport(1280, 720);
  window.dispatchEvent(new Event('resize'));
  await vi.waitFor(() =>
    expect(document.querySelector('.drawer[open]')).toBeNull(),
  );
});

it('pliega la barra lateral con el teclado y restaura el menú sin perder el foco', async () => {
  await page.viewport(1280, 800);
  directory();
  const toggle = page.getByRole('button', { name: 'Contraer menú lateral' });
  const navigation = page.getByRole('navigation', {
    name: 'Navegación principal',
  });
  await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(navigation.element().querySelector('a[href$="/docs"]')).toBeNull();
  const control = toggle.element();
  if (!(control instanceof HTMLButtonElement))
    throw new Error('Falta el botón de la barra lateral.');
  const panelId = control.getAttribute('aria-controls');
  if (!panelId) throw new Error('Falta la región controlada.');
  const width = () =>
    document.querySelector('.sidebar')?.getBoundingClientRect().width ?? 0;
  const expandedWidth = width();
  control.focus();
  await userEvent.keyboard('{Enter}');
  const expand = page.getByRole('button', { name: 'Expandir menú lateral' });
  await expect.element(expand).toHaveAttribute('aria-expanded', 'false');
  await expect.element(expand).toHaveFocus();
  expect(document.getElementById(panelId)?.contains(navigation.element())).toBe(
    true,
  );
  const directoryLink = navigation.getByRole('link', { name: 'Directorio' });
  const profileLink = navigation.getByRole('link', { name: 'Perfil' });
  await expect.element(directoryLink).toBeVisible();
  await expect.element(profileLink).toHaveAttribute('href', '/profile');
  expect(
    directoryLink.element().querySelector('.material-icon.group'),
  ).not.toBeNull();
  const label = directoryLink.element().querySelector('.nav-label');
  if (!label) throw new Error('Falta la etiqueta del directorio.');
  expect(getComputedStyle(label).display).toBe('none');
  expect(width()).toBeLessThan(expandedWidth);
  await userEvent.keyboard('{Space}');
  await expect.element(toggle).toHaveFocus();
  await expect.element(directoryLink).toBeVisible();
  expect(width()).toBe(expandedWidth);
});

it('centraliza la cuenta y cambia el idioma desde el perfil', async () => {
  open({ name: 'profile', props: { data: session, params: {} } });
  await expect.element(page.getByText(session.identity.username)).toBeVisible();
  await page.getByRole('combobox', { name: 'Idioma' }).click();
  await page.getByRole('option', { name: 'English (MX)' }).click();
  await expect
    .element(page.getByRole('heading', { name: 'Profile' }))
    .toBeVisible();
  await expect
    .element(page.getByRole('button', { name: 'Sign out' }))
    .toBeVisible();
});

it('configura Swagger sin adjuntar la sesión del panel', async () => {
  let credentials: RequestCredentials | undefined;
  vi.spyOn(window, 'fetch').mockImplementation((input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : input,
      location.origin,
    );
    if (url.pathname !== '/api/openapi.json')
      return Promise.resolve(new Response(null, { status: 204 }));
    credentials =
      init?.credentials ??
      (input instanceof Request ? input.credentials : undefined);
    return Promise.resolve(
      Response.json({
        openapi: '3.1.0',
        info: { title: 'Contrato de prueba', version: '1.0.0' },
        paths: {},
      }),
    );
  });
  open({ name: 'docs' });
  await expect
    .element(page.getByText('Contrato de prueba', { exact: false }))
    .toBeVisible();
  expect(credentials).toBe('omit');
  await page.getByRole('button', { name: 'English (MX)' }).click();
  await expect
    .element(page.getByRole('heading', { name: 'API documentation' }))
    .toBeVisible();
});

it('ofrece volver al portal al fallar la carga del detalle', async () => {
  open({ name: 'error' });
  const dialog = page.getByRole('alertdialog', {
    name: 'Página no disponible',
  });
  await dialog.getByRole('button', { name: 'Volver al portal' }).click();
  await vi.waitFor(() =>
    expect(goto).toHaveBeenCalledWith('/', { replaceState: true }),
  );
});

it('observa envíos POST nativos del mismo origen hasta el regreso de la página', async () => {
  login();
  flushSync();
  const [form] = vi.mocked(enhance).mock.calls[0] ?? [];
  if (!form) throw new Error('Falta el formulario nativo.');
  const submit = () =>
    new SubmitEvent('submit', { bubbles: true, cancelable: true });
  const root = document.querySelector('.page-content');
  root?.dispatchEvent(submit());
  form.method = 'get';
  form.dispatchEvent(submit());
  form.method = 'post';
  form.action = 'https://other.test/login';
  form.dispatchEvent(submit());
  form.action = '/login';
  const cancelled = submit();
  cancelled.preventDefault();
  form.dispatchEvent(cancelled);
  flushSync();
  expect(root?.hasAttribute('inert')).toBe(false);

  form.dispatchEvent(submit());
  form.dispatchEvent(submit());
  await expect.element(page.getByRole('progressbar')).toBeVisible();
  window.dispatchEvent(new PageTransitionEvent('pageshow'));
  await vi.waitFor(() => expect(root?.hasAttribute('inert')).toBe(false));
});

function editRoute(sessionRemainingMs?: number): View {
  return {
    name: 'edit',
    props: {
      data: { ...session, customer, sessionRemainingMs },
      form: null,
      params: { customer_id: customer.id },
    },
  };
}

it('pide confirmación al salir con un cambio de estado pendiente', async () => {
  open(editRoute());
  await expect
    .element(page.getByRole('radio', { name: 'Pendiente' }))
    .toBeChecked();
  const [guard] = vi.mocked(beforeNavigate).mock.calls[0] ?? [];
  if (!guard) throw new Error('Falta el guard de edición.');
  const cancel = vi.fn();
  const transition = {
    type: 'goto',
    from: null,
    willUnload: false,
    shallow: false,
    complete: Promise.resolve(),
    cancel,
    to: {
      url: new URL('/', location.origin),
      params: {},
      route: { id: '/(protected)' },
      scroll: null,
    },
  } as const;
  guard(transition);
  expect(cancel).not.toHaveBeenCalled();
  await page.getByRole('radio', { name: 'Activo' }).click();
  await page.getByRole('radio', { name: 'Pendiente' }).click();
  guard(transition);
  expect(cancel).not.toHaveBeenCalled();
  await page.getByRole('radio', { name: 'Activo' }).click();
  guard(transition);
  expect(cancel).toHaveBeenCalledOnce();
  vi.mocked(match).mockResolvedValue({ id: '/(protected)', params: {} });
  const dialog = page.getByRole('dialog', {
    name: '¿Salir con cambios pendientes?',
  });
  await dialog.getByRole('button', { name: 'Descartar y salir' }).click();
  await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/'));
  await expect
    .element(page.getByRole('radio', { name: 'Pendiente' }))
    .toBeChecked();
});

it('redirige al login cuando vence la sesión con el portal abierto', async () => {
  open(editRoute(5));
  await vi.waitFor(() =>
    expect(goto).toHaveBeenCalledWith('/login?session=expired', {
      replaceState: true,
      invalidateAll: true,
    }),
  );
});

it('recupera el directorio y restaura los controles al quitar un filtro sin coincidencias', async () => {
  const respond = vi.fn((url: URL) =>
    Promise.resolve(
      url.searchParams.has('status')
        ? directoryReply(url, [], 0)
        : directoryReply(url),
    ),
  );
  directoryTransport(respond);
  directory(503, Date.now() - 1);
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: 'Volver a intentar' }).click();
  await expect.element(page.getByRole('table')).toBeVisible();
  await page.getByRole('combobox', { name: 'Estado', exact: true }).click();
  await page.getByRole('option', { name: 'Activos', exact: true }).click();
  await expect
    .element(page.getByRole('status'))
    .toHaveTextContent('No se encontraron coincidencias.');
  updates.set(directoryRoute());
  await expect
    .element(page.getByRole('status'))
    .toHaveTextContent('No se encontraron coincidencias.');
  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await expect.element(page.getByRole('table')).toBeVisible();
  expect(respond).toHaveBeenCalledTimes(3);
});

it('ignora opciones de idioma ajenas al contrato antes de mejorar el selector', () => {
  login();
  const native = document.querySelector('select.native-select');
  if (!(native instanceof HTMLSelectElement))
    throw new Error('Falta el selector.');
  native.add(new Option('Otro', 'unexpected'));
  native.value = 'unexpected';
  native.dispatchEvent(new Event('change', { bubbles: true }));
  flushSync();
  expect(document.documentElement.lang).toBe('es-MX');
});

it('conserva el resultado durante una consulta no autorizada y ofrece cerrar el aviso', async () => {
  directoryTransport(() =>
    Promise.resolve(new Response(null, { status: 403 })),
  );
  directory();
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Acceso restringido' });
  await dialog.getByRole('button', { name: 'Cerrar' }).click();
  expect(goto).not.toHaveBeenCalled();
  await expect
    .element(page.getByRole('button', { name: 'Reintentar consulta' }))
    .toBeVisible();
});

it('ignora el tamaño y página actuales al interactuar con el paginador', async () => {
  const respond = vi.fn((url: URL) => Promise.resolve(directoryReply(url)));
  directoryTransport(respond);
  directory();
  await page.getByRole('button', { name: 'Página 1', exact: true }).click();
  await page.getByRole('combobox', { name: 'Clientes por página' }).click();
  await page.getByRole('option', { name: '25', exact: false }).click();
  expect(respond).not.toHaveBeenCalled();
});

it('deja la navegación cerrada cuando cambia la ruta en el escritorio', async () => {
  await page.viewport(1280, 720);
  directory();
  const [notify] = vi.mocked(afterNavigate).mock.calls[1] ?? [];
  if (!notify) throw new Error('Falta el observador de navegación protegida.');
  notify({
    type: 'goto',
    from: null,
    to: null,
    willUnload: false,
    shallow: false,
    complete: Promise.resolve(),
  });
  expect(document.querySelector('.drawer[open]')).toBeNull();
});

it('descarta el diálogo de error sin navegar cuando el usuario lo cierra', async () => {
  open({ name: 'error' });
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: 'Cerrar' }).click();
  expect(goto).not.toHaveBeenCalled();
});

it('no carga el contrato Swagger después de abandonar la vista', async () => {
  const transport = vi
    .spyOn(window, 'fetch')
    .mockResolvedValue(new Response(null, { status: 204 }));
  open({ name: 'docs' });
  flushSync();
  if (!view) throw new Error('Falta la vista Swagger.');
  await unmount(view);
  view = undefined;
  await vi.dynamicImportSettled();
  expect(
    transport.mock.calls.some(
      ([input]) =>
        typeof input === 'string' && input.endsWith('/api/openapi.json'),
    ),
  ).toBe(false);
});

it('tolera que el formulario de acceso se desmonte después de navegar', async () => {
  login();
  await page
    .getByRole('textbox', { name: 'Usuario' })
    .fill('member@example.test');
  await page.getByPlaceholder('Tu contraseña').fill('synthetic-password');
  const { input, submit } = action();
  const finish = await submit(input);
  if (!finish) throw new Error('Falta el resultado de acceso.');
  const update = vi.fn<() => Promise<void>>().mockImplementation(async () => {
    input.formElement.replaceChildren();
    if (view) await unmount(view);
    view = undefined;
  });
  await finish({
    ...input,
    result: { type: 'redirect', location: '/', status: 303 },
    update,
  });
  expect(update).toHaveBeenCalledWith({ reset: false });
});

it('ignora eventos de cambio que no provienen del selector de estado', async () => {
  open(editRoute());
  flushSync();
  const [form] = vi.mocked(enhance).mock.calls[0] ?? [];
  if (!form) throw new Error('Falta el formulario de estado.');
  form.dispatchEvent(new Event('change', { bubbles: true }));
  await expect
    .element(page.getByRole('radio', { name: 'Pendiente' }))
    .toBeChecked();
});
