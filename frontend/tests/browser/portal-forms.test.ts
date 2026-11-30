import { mount, unmount } from 'svelte';
import { enhance, type SubmitFunction } from '$app/forms';
import { goto } from '$app/navigation';
import { page, userEvent } from 'vitest/browser';
import { afterEach, expect, it, vi } from 'vitest';
import RouteView from '../unit/fixtures/RouteView.svelte';
import type { View } from '../unit/fixtures/route-view';

vi.mock('$app/forms', () => ({ enhance: vi.fn() }));
vi.mock('$app/navigation', () => ({
  afterNavigate: vi.fn(),
  beforeNavigate: vi.fn(),
  goto: vi.fn(),
}));
vi.mock('$app/state', () => ({
  page: {
    route: { id: '/(protected)/customers/[customer_id]' },
    status: 404,
    url: new URL(location.href),
  },
}));

let view: ReturnType<typeof RouteView> | undefined;

afterEach(async () => {
  if (view) await unmount(view);
  view = undefined;
  vi.restoreAllMocks();
  vi.mocked(enhance).mockClear();
  vi.mocked(goto).mockReset();
});

function open(route: View) {
  view = mount(RouteView, { target: document.body, props: { view: route } });
}

function login(retryUntil?: number) {
  open({
    name: 'login',
    props: {
      params: {},
      data: { sessionExpired: false, locale: 'es-MX' },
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
  login();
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

it('distingue cancelar y confirmar un cambio en el formulario de estado', async () => {
  open({
    name: 'detail',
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
  const accepted = second.submit(second.input);
  await dialog.getByRole('button', { name: 'Confirmar cambio' }).click();
  const finish = await accepted;
  if (!finish) throw new Error('Falta el resultado del envío confirmado.');
  expect(second.input.formData.get('confirmed')).toBe('true');
  expect(second.input.formData.get('status')).toBe('ACTIVE');
  const update = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  await finish({
    ...second.input,
    result: {
      type: 'success',
      status: 200,
      location: '/customers/synthetic-customer',
    },
    update,
  });
  expect(update).toHaveBeenCalledWith({ reset: false });
  await expect
    .element(page.getByRole('button', { name: 'Guardar estado' }))
    .toBeEnabled();
});

function directory(status = 0) {
  open({
    name: 'customers',
    props: {
      data: {
        ...session,
        customers: {
          value: { items: status ? [] : [customer], total: status ? 0 : 51 },
          status,
          retryUntil: undefined,
        },
      },
      form: null,
      params: {},
    },
  });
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
    const total = secondPage ? 51 : 0;
    return Promise.resolve(
      Response.json({
        success: true,
        data: secondPage ? [customer] : [],
        error: null,
        meta: {
          request_id: 'a'.repeat(32),
          trace_id: null,
          timestamp: customer.created_at,
          pagination: {
            page: secondPage ? 2 : 1,
            page_size: 25,
            total_items: total,
            total_pages: secondPage ? 3 : 0,
            has_next: secondPage,
            has_previous: secondPage,
          },
        },
      }),
    );
  });
  directory();
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await expect.element(page.getByText('Página 2 de 3')).toBeVisible();
  expect(request?.search).toBe('?page=2');
  await page
    .getByRole('searchbox', { name: 'Buscar' })
    .fill('Sin coincidencia');
  await expect
    .element(page.getByText('No se encontraron coincidencias.'))
    .toBeVisible();
  expect(request?.searchParams.get('search')).toBe('Sin coincidencia');
  expect(request?.searchParams.has('page')).toBe(false);
  await expect
    .element(page.getByRole('button', { name: 'Siguiente', exact: true }))
    .toBeDisabled();
});

it('redirige al login cuando vence la sesión al abrir el directorio', async () => {
  directory(401);
  await vi.waitFor(() =>
    expect(goto).toHaveBeenCalledWith('/login?session=expired', {
      replaceState: true,
    }),
  );
});

it('renderiza los estados del catálogo y recupera el foco después de cerrar la navegación', async () => {
  await page.viewport(390, 844);
  open({ name: 'catalog' });
  const selector = page.getByRole('combobox', { name: 'Estado', exact: true });
  await selector.click();
  await page.getByRole('option', { name: 'Bloqueado' }).click();
  await expect.element(selector).toHaveFocus();
  await expect
    .element(selector.getByText('Bloqueado', { exact: true }))
    .toBeVisible();
  await selector.click();
  await userEvent.keyboard('{ArrowDown}{Escape}');
  await expect.element(selector).toHaveAttribute('aria-expanded', 'false');

  const navigation = page.getByRole('button', { name: 'Abrir navegación' });
  await navigation.click();
  const dialog = page.getByRole('dialog', { name: 'Navegación principal' });
  await expect.element(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cerrar navegación' }).click();
  await expect.element(navigation).toHaveAttribute('aria-expanded', 'false');
  await expect.element(navigation).toHaveFocus();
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
