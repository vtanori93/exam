import { isRecord } from '../../src/lib/shared/problem';
import { WebSocket } from 'ws';
import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

const expiredPath =
  process.env.E2E_EXPIRED_TOKEN_FILE ?? '/tmp/customer-e2e-expired';
const expired = existsSync(expiredPath)
  ? readFileSync(expiredPath, 'utf8')
  : 'synthetic-invalid-session';
const username = process.env.E2E_USERNAME ?? '';
const password = readFileSync(
  process.env.E2E_PASSWORD_FILE ?? '/tmp/customer-e2e-password',
  'utf8',
).trimEnd();

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Usuario').fill(username);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Clientes', exact: true }),
  ).toBeVisible();
}

test('guards pages and JSON routes, rejects origins and expired sessions', async ({
  page,
  context,
}) => {
  for (const path of [
    '/',
    '/profile',
    '/customers/new',
    '/customers/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/edit',
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
  expect((await page.request.get('/api/customers')).status()).toBe(401);
  const rejected = await page.request.post('/api/customers', {
    headers: { Origin: 'https://other.example' },
    data: { name: 'Eva', email: 'eva@example.com' },
  });
  expect(rejected.status()).toBe(403);
  await context.addCookies([
    {
      name: 'customer_session',
      value: expired,
      url: page.url(),
      httpOnly: true,
    },
  ]);
  await page.goto('/');
  await expect(page).toHaveURL(/\/login\?session=expired$/);
  await expect(
    page.getByRole('dialog', { name: 'Sesión vencida' }),
  ).toContainText('Tu sesión terminó');
  expect(
    (await context.cookies()).some((item) => item.name === 'customer_session'),
  ).toBe(false);
  await context.addCookies([
    {
      name: 'customer_session_seen',
      value: '1',
      url: page.url(),
      httpOnly: true,
    },
  ]);
  await page.goto('/components');
  await expect(page).toHaveURL(/\/login\?session=expired$/);
  await expect(
    page.getByRole('dialog', { name: 'Sesión vencida' }),
  ).toContainText('Tu sesión terminó');
  expect(
    (await context.cookies()).some(
      (item) => item.name === 'customer_session_seen',
    ),
  ).toBe(false);
});

test('homologa fallas de negocio y conserva el intercambio OAuth2', async ({
  request,
  baseURL,
}) => {
  const origin = baseURL ?? 'http://localhost:3000';
  const business = [
    [
      await request.get('/api/unknown', { headers: { Accept: 'text/html' } }),
      404,
      'not_found',
    ],
    [
      await request.delete('/api/health', { headers: { Origin: origin } }),
      405,
      'method_not_allowed',
    ],
    [await request.get('/api/customers'), 401, 'unauthorized'],
    [await request.delete('/api/health'), 403, 'forbidden'],
  ] as const;
  for (const [response, status, code] of business) {
    expect(response.status()).toBe(status);
    expect(response.headers()['content-type']).toContain('application/json');
    expect(await response.json()).toMatchObject({
      success: false,
      data: null,
      error: { code, message: expect.any(String), details: [] },
      meta: {
        request_id: response.headers()['x-request-id'],
        timestamp: expect.any(String),
        pagination: null,
      },
    });
  }
  expect(business[1][0].headers().allow).toContain('GET');
  expect(business[2][0].headers()['www-authenticate']).toBe('Bearer');

  const wrongOrigin = await request.post('/api/auth/token', {
    headers: { Origin: 'https://other.test', Accept: 'text/html' },
    form: { username: 'synthetic', password: 'synthetic' },
  });
  expect(wrongOrigin.status()).toBe(403);
  expect(await wrongOrigin.json()).toEqual({
    error: 'forbidden',
    error_description: expect.any(String),
  });

  const badTokenRequest = await request.post('/api/auth/token', {
    headers: { Origin: origin },
    form: { username: 'synthetic' },
  });
  expect(badTokenRequest.status()).toBe(400);
  expect(await badTokenRequest.json()).toEqual({
    error: 'invalid_request',
    error_description: expect.any(String),
  });
});

test('recupera el acceso local y presenta los rechazos en ventanas del portal', async ({
  page,
  baseURL,
}) => {
  const loginURL = new URL('/login', baseURL);
  const alternate = new URL(loginURL);
  alternate.hostname = '127.0.0.1';
  await page.goto(alternate.href);
  await expect(page).toHaveURL(loginURL.href);

  const response = await page.request.post('/login', {
    headers: { Origin: 'https://other.example', Accept: 'text/html' },
    form: { username: 'synthetic-user', password: 'synthetic-password' },
  });
  expect(response.status()).toBe(403);
  const fallback = await response.text();
  expect(fallback).toContain('role="alertdialog"');
  expect(fallback).toContain('Volver al portal');

  await page.route('**/login', async (route) => {
    if (route.request().method() === 'POST') {
      await route.fulfill({
        status: 403,
        contentType: 'text/plain',
        body: 'Mensaje interno de prueba.',
      });
    } else await route.continue();
  });
  await page.getByLabel('Usuario').fill('synthetic-user');
  const passwordField = page.getByLabel('Contraseña', { exact: true });
  await passwordField.fill('synthetic-password');
  await expect(
    page.locator('.leading .person[aria-hidden="true"]'),
  ).toBeVisible();
  await expect(
    page.locator('.leading .lock[aria-hidden="true"]'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
  await expect(passwordField).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Ocultar contraseña' }).click();
  await expect(passwordField).toHaveAttribute('type', 'password');
  await expect(passwordField).toHaveValue('synthetic-password');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toHaveAccessibleName('Acceso restringido');
  await expect(dialog).not.toContainText('Mensaje interno de prueba.');
  await dialog.getByRole('button', { name: 'Cerrar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Iniciar sesión' }),
  ).toBeVisible();
  await expect(page.getByLabel('Contraseña', { exact: true })).toHaveValue('');

  const missing = await page.goto('/pagina-inexistente');
  expect(missing?.status()).toBe(404);
  await expect(dialog).toHaveAccessibleName('Página no disponible');
  await dialog.getByRole('button', { name: 'Volver al portal' }).click();
  await expect(page).toHaveURL(loginURL.href);
});

test('uses a private session and manages clients on a phone', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const cookie = (await context.cookies()).find(
    (item) => item.name === 'customer_session',
  );
  expect(cookie?.httpOnly).toBe(true);
  expect(await page.content()).not.toContain(cookie?.value);
  expect(
    await page.evaluate(() => [localStorage.length, sessionStorage.length]),
  ).toEqual([0, 0]);
  await expect(page.getByRole('status')).toHaveText(
    'No hay clientes para mostrar.',
  );
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page.getByPlaceholder('Nombre o correo')).toHaveCount(0);
  await expect(
    page.getByRole('navigation', { name: 'Paginación' }),
  ).toHaveCount(0);
  await expect(page.getByLabel('Nombre', { exact: true })).toHaveCount(0);
  const openProfile = async (label = 'Perfil', menu = 'Abrir navegación') => {
    await page.getByRole('button', { name: menu }).click();
    await page.getByRole('link', { name: label }).click();
  };
  await openProfile();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(
    page.getByRole('heading', { name: 'Perfil', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Cuenta' })).toContainText(
    username,
  );
  await page.getByRole('combobox', { name: 'Idioma' }).click();
  await page.getByRole('option', { name: 'English (MX)' }).click();
  await expect(
    page.getByRole('heading', { name: 'Profile', exact: true }),
  ).toBeVisible();
  await page.getByRole('combobox', { name: 'Language' }).click();
  await page.getByRole('option', { name: 'Español (MX)' }).click();
  await page.getByRole('button', { name: 'Abrir navegación' }).click();
  await page.getByRole('link', { name: 'Directorio' }).click();
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toHaveCount(
    0,
  );
  await page.getByRole('link', { name: 'Nuevo cliente' }).click();
  await expect(page).toHaveURL(/\/customers\/new$/);
  for (const placeholder of ['Ej. Ana Pérez', 'Ej. ana@example.com']) {
    await expect(
      page.getByPlaceholder(placeholder, { exact: true }),
    ).toBeVisible();
  }
  expect(
    await page
      .getByLabel('Nombre', { exact: true })
      .evaluate((field: HTMLInputElement) => field.validity.valueMissing),
  ).toBe(true);
  const register = page.getByRole('button', { name: 'Registrar cliente' });
  await expect(register).toBeDisabled();
  await page.getByLabel('Nombre', { exact: true }).fill('   ');
  await page.getByLabel('Correo electrónico').fill('maria-e2e@example.com');
  await expect(register).toBeDisabled();
  await page.getByLabel('Nombre', { exact: true }).fill('María E2E');
  await page.getByLabel('Correo electrónico').fill('maria@ejemplo');
  await expect(register).toBeDisabled();
  await page.getByLabel('Correo electrónico').fill('maria-e2e@example.com');
  await expect(register).toBeEnabled();
  let createRequests = 0;
  await page.route(
    (url) => url.pathname === '/customers/new',
    async (route) => {
      if (route.request().method() === 'POST') {
        createRequests += 1;
        await expect(
          page.locator('main form button').filter({ hasText: 'Registrando…' }),
        ).toBeDisabled();
      }
      await route.continue();
    },
  );
  const confirmation = page.getByRole('dialog', {
    name: '¿Registrar este cliente?',
  });
  await register.click();
  await expect(confirmation).toContainText('María E2E');
  await expect(confirmation).toContainText('maria-e2e@example.com');
  await confirmation.getByRole('button', { name: 'Cancelar' }).click();
  await expect(register).toBeFocused();
  expect(createRequests).toBe(0);
  await register.click();
  await confirmation
    .getByRole('button', { name: 'Confirmar registro' })
    .click();
  await expect(page).toHaveURL(/\/$/);
  const createdDialog = page.getByRole('dialog', {
    name: 'Operación completada',
  });
  await expect(createdDialog).toContainText('Cliente registrado.');
  await createdDialog.getByRole('button', { name: 'Cerrar' }).click();
  expect(createRequests).toBe(1);
  await page.getByLabel('Buscar').fill('no coincide');
  await expect(page.getByRole('status')).toHaveText(
    'No se encontraron coincidencias.',
  );
  await expect(page.getByRole('searchbox', { name: 'Buscar' })).toHaveCount(0);
  await expect(
    page.getByRole('navigation', { name: 'Paginación' }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await page.getByLabel('Buscar').fill('maria-e2e');
  await page.getByRole('combobox', { name: 'Estado', exact: true }).click();
  await page.getByRole('option', { name: 'Pendientes', exact: true }).click();
  const change = page.getByRole('combobox', {
    name: 'Nuevo estado de María E2E',
  });
  const save = page.getByRole('button', {
    name: 'Aplicar estado de María E2E',
  });
  await expect(save).toBeDisabled();
  await change.selectOption('ACTIVE');
  await expect(save).toBeEnabled();
  await save.click();
  await page.getByRole('button', { name: 'Confirmar cambio' }).click();
  const saved = page.getByRole('dialog', { name: 'Operación completada' });
  await expect(saved).toContainText('Estado actualizado.');
  await saved.getByRole('button', { name: 'Cerrar' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('status')).toHaveText(
    'No se encontraron coincidencias.',
  );
  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await page.getByRole('link', { name: 'Ver detalle de María E2E' }).click();
  await expect(
    page.locator('dd').getByText('Activo', { exact: true }),
  ).toBeVisible();
  await openProfile();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get('/api/customers')).status()).toBe(401);
});

test('shows loading and API errors when refreshing a filter', async ({
  page,
}) => {
  await signIn(page);
  await page.route('**/api/customers?status=ACTIVE', async (route) => {
    await expect(
      page.getByRole('progressbar', { name: 'Actividad del portal' }),
    ).toBeVisible();
    await route.fulfill({
      status: 503,
      json: { message: 'API de prueba no disponible.', errors: [] },
    });
  });
  await page.getByRole('combobox', { name: 'Estado', exact: true }).click();
  await page.getByRole('option', { name: 'Activos', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toContainText(
    'No se pudo consultar el servicio.',
  );
});

test('envía el acceso, el alta y la edición sin JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    ...(baseURL ? { baseURL } : {}),
  });
  try {
    const page = await context.newPage();
    await signIn(page);
    await expect(page.getByRole('table')).toBeVisible();
    await page.getByRole('link', { name: 'Nuevo cliente' }).click();
    await page.getByLabel('Nombre', { exact: true }).fill('Ana sin JavaScript');
    await page.getByLabel('Correo electrónico').fill('ana-native@example.com');
    await page
      .getByRole('checkbox', { name: 'Confirmo el registro del cliente' })
      .check();
    await page.getByRole('button', { name: 'Registrar cliente' }).click();
    await expect(page).toHaveURL(/\/$/);
    const result = page.getByRole('dialog', { name: 'Operación completada' });
    await expect(result).toContainText('Cliente registrado.');
    await result.getByRole('link', { name: 'Cerrar' }).click();
    await page
      .getByRole('link', { name: 'Ver detalle de Ana sin JavaScript' })
      .click();
    await page.getByRole('link', { name: 'Editar estado' }).click();
    await page.getByRole('radio', { name: 'Activo', exact: true }).check();
    await page
      .getByRole('checkbox', { name: 'Confirmo el nuevo estado' })
      .check();
    await page.getByRole('button', { name: 'Guardar estado' }).click();
    await expect(result).toContainText('Estado actualizado.');
    await result.getByRole('link', { name: 'Cerrar' }).click();
    await page.getByRole('link', { name: 'Volver al detalle' }).click();
    await expect(
      page.locator('dd').getByText('Activo', { exact: true }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test('Swagger del portal conserva los estilos de Swagger de FastAPI', async ({
  page,
  context,
}) => {
  const reference = await context.newPage();
  const backend = process.env.E2E_BACKEND_URL ?? 'http://localhost:8000';
  async function sample(target: typeof page, url: string) {
    await target.goto(url);
    await target
      .getByRole('button', { name: 'Authorize', exact: true })
      .first()
      .click();
    return target.evaluate(() => {
      const styles = new Map([
        ['.swagger-ui', ['box-sizing', 'line-height']],
        ['.info .title', ['letter-spacing', 'overflow-wrap']],
        ['.dialog-ux input', ['min-height', 'color', 'padding']],
      ]);
      return Array.from(styles, ([selector, properties]) => {
        const node = document.querySelector(selector);
        if (!node) throw new Error('Falta el control de Swagger: ' + selector);
        const computed = getComputedStyle(node);
        return properties.map((property) =>
          computed.getPropertyValue(property),
        );
      });
    });
  }
  try {
    const [portal, standard] = await Promise.all([
      sample(page, '/docs'),
      sample(reference, backend + '/docs'),
    ]);
    expect(portal).toEqual(standard);
  } finally {
    await reference.close();
  }
});

for (const target of ['frontend', 'backend']) {
  test(`authorizes and runs a protected operation in ${target} Swagger`, async ({
    page,
  }) => {
    const server =
      target === 'frontend'
        ? ''
        : (process.env.E2E_BACKEND_URL ?? 'http://localhost:8000');
    await page.goto(`${server}/docs`);
    const swagger = page.locator('.swagger-ui').first();
    await expect(swagger).toHaveCSS('font-family', /^Candara\b/);
    expect(
      await page.evaluate(async () => {
        const faces = await document.fonts.load('400 16px Candara');
        return faces.some((face) => face.status === 'loaded');
      }),
    ).toBe(true);
    await page
      .getByRole('button', { name: 'Authorize', exact: true })
      .first()
      .click();
    const dialog = page.locator('.dialog-ux');
    await dialog.getByLabel('username', { exact: false }).fill(username);
    await dialog.getByLabel('password', { exact: false }).fill(password);
    const tokenRequest = page.waitForResponse(
      (response) =>
        response
          .url()
          .endsWith(
            target === 'frontend' ? '/api/auth/token' : '/auth/token',
          ) && response.request().method() === 'POST',
    );
    await dialog
      .getByRole('button', { name: 'Apply given OAuth2 credentials' })
      .click();
    expect((await tokenRequest).status()).toBe(200);
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    const operation = page
      .locator('.opblock-get')
      .filter({ has: page.locator('[data-path="/customers"]') })
      .first();
    await operation.locator('.opblock-summary-control').click();
    await operation.getByRole('button', { name: 'Try it out' }).click();
    const listing = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.endsWith('/customers') &&
        response.request().method() === 'GET',
    );
    await operation.getByRole('button', { name: 'Execute' }).click();
    const response = await listing;
    expect(response.status()).toBe(200);
    expect((await response.request().allHeaders()).authorization).toMatch(
      /^Bearer /,
    );
  });
}

test('shares the login quota between FastAPI and the BFF', async ({
  request,
  baseURL,
  page,
}) => {
  const backend = process.env.E2E_BACKEND_URL ?? 'http://localhost:8000';
  const subject = 'synthetic-login-quota';
  const form = { username: subject, password: 'synthetic-invalid' };
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const response = await request.post(backend + '/auth/token', { form });
    expect(response.status()).toBe(400);
  }
  const response = await request.post('/api/auth/token', {
    headers: { Origin: new URL('/login', baseURL).origin },
    form: { ...form, username: subject.toUpperCase() },
  });
  expect(response.status()).toBe(429);
  expect(response.headers()['retry-after']).toBe('60');
  expect(await response.json()).toMatchObject({
    error: 'rate_limited',
    error_description: expect.any(String),
  });
  await page.goto('/login');
  await page.getByLabel('Usuario').fill(subject);
  await page.getByLabel('Contraseña', { exact: true }).fill(form.password);
  let submissions = 0;
  page.on('request', (event) => {
    if (event.method() === 'POST' && new URL(event.url()).pathname === '/login')
      submissions++;
  });
  const submit = page.getByRole('button', { name: 'Ingresar' });
  await submit.click();
  const alert = page.getByRole('alertdialog');
  await expect(alert).toContainText(/Espera \d+ s/);
  await alert.getByRole('button', { name: 'Cerrar' }).click();
  await page.getByLabel('Contraseña', { exact: true }).fill(form.password);
  await submit.click();
  expect(submissions).toBe(1);
});

test('updates a second tab when customers are created or changed', async ({
  page,
  context,
}) => {
  await signIn(page);
  const observer = await context.newPage();
  const subscribed = new Promise<void>((resolve) => {
    observer.on('websocket', (socket) => {
      if (!socket.url().endsWith('/api/customers/events')) return;
      socket.on('framereceived', ({ payload }) => {
        if (payload === 'customers.changed') resolve();
      });
    });
  });
  await observer.goto('/');
  await subscribed;
  const headers = { Origin: new URL(page.url()).origin };
  const created = await page.request.post('/api/customers', {
    headers,
    data: { name: 'Cliente en tiempo real', email: 'realtime-e2e@example.com' },
  });
  expect(created.status()).toBe(201);
  const row = observer.getByRole('row', { name: /Cliente en tiempo real/ });
  const badge = row.locator('.badge');
  await expect(badge).toHaveText('Pendiente');
  const reply: unknown = await created.json();
  const body =
    isRecord(reply) && reply.success === true ? reply.data : undefined;
  if (!isRecord(body) || typeof body.id !== 'string')
    throw new Error('La API devolvió un identificador inválido.');
  const { id } = body;
  const changed = await page.request.patch(`/api/customers/${id}/status`, {
    headers,
    data: { status: 'BLOCKED' },
  });
  expect(changed.status()).toBe(200);
  await expect(badge).toHaveText('Bloqueado');
  await expect(row.getByRole('combobox')).toHaveValue('BLOCKED');
  await observer.close();
});

test('rejects websocket upgrades without a session or from an external origin', async ({
  baseURL,
}) => {
  const origin = new URL('/', baseURL);
  const address = new URL('/api/customers/events', origin);
  address.protocol = address.protocol === 'https:' ? 'wss:' : 'ws:';

  function rejection(headers: Record<string, string>) {
    return new Promise<number | undefined>((resolve, reject) => {
      const socket = new WebSocket(address, {
        headers,
        handshakeTimeout: 5000,
      });
      socket.once('error', reject);
      socket.once('open', () => {
        socket.terminate();
        reject(
          new Error('El WebSocket aceptó una conexión que debía rechazar.'),
        );
      });
      socket.once('unexpected-response', (_request, response) => {
        response.resume();
        resolve(response.statusCode);
        socket.terminate();
      });
    });
  }

  expect(await rejection({ Origin: origin.origin })).toBe(401);
  expect(
    await rejection({
      Origin: origin.origin,
      Cookie: 'customer_session=synthetic-invalid-jwt',
    }),
  ).toBe(403);
  expect(await rejection({ Origin: 'https://example.com' })).toBe(403);
});

test('confirma una mutación una sola vez y Escape permite cancelar sin enviarla', async ({
  page,
  context,
}) => {
  await page.clock.install();
  await signIn(page);
  const origin = new URL(page.url()).origin;
  const created = await page.request.post('/api/customers', {
    headers: { Origin: origin },
    data: {
      name: 'Cliente para confirmar',
      email: 'confirm-dialog@example.com',
    },
  });
  expect(created.status()).toBe(201);
  const reply: unknown = await created.json();
  const body =
    isRecord(reply) && reply.success === true ? reply.data : undefined;
  if (!isRecord(body) || typeof body.id !== 'string')
    throw new Error('Identificador inválido.');
  await page.goto('/customers/' + body.id + '/edit');
  await page.getByRole('radio', { name: 'Activo' }).check();
  let writes = 0;
  page.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      new URL(request.url()).pathname.startsWith('/customers/')
    )
      writes++;
  });
  const save = page.getByRole('button', { name: 'Guardar estado' });
  await save.click();
  const modal = page.getByRole('dialog', { name: '¿Guardar el nuevo estado?' });
  await expect(modal.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(
    modal.getByRole('button', { name: 'Confirmar cambio' }),
  ).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(modal.getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  expect(writes).toBe(0);
  await save.click();
  await modal.getByRole('button', { name: 'Confirmar cambio' }).click();
  const saved = page.getByRole('dialog', { name: 'Operación completada' });
  await expect(saved).toContainText('Estado actualizado.');
  await saved.getByRole('button', { name: 'Cerrar' }).click();
  expect(writes).toBe(1);
  await page.getByRole('radio', { name: 'Bloqueado', exact: true }).check();
  // El navegador elimina la cookie HttpOnly al alcanzar su Max-Age.
  await context.clearCookies({ name: 'customer_session' });
  await page.clock.fastForward(15 * 60 * 1000);
  await expect(page).toHaveURL(/\/login\?session=expired$/);
  await expect(
    page.getByRole('dialog', { name: 'Sesión vencida' }),
  ).toContainText('Tu sesión terminó');
  expect((await context.cookies()).map(({ name }) => name)).not.toContain(
    'customer_session_seen',
  );
});

test('busca en servidor y cambia de página y tamaño', async ({ page }) => {
  await signIn(page);
  const headers = { Origin: new URL(page.url()).origin };
  for (let index = 0; index < 26; index++) {
    const result = await page.request.post('/api/customers', {
      headers,
      data: {
        name: 'Cliente paginado ' + index,
        email: `paginado-${index}@example.com`,
      },
    });
    expect(result.status()).toBe(201);
  }
  await page.getByLabel('Buscar').fill('Cliente paginado');
  await expect(page.getByText('Mostrando 1–25 de 26 clientes')).toBeVisible();
  const navigation = page.getByRole('navigation', { name: 'Paginación' });
  const transfer = Promise.withResolvers<void>();
  await page.route('**/api/customers?**', async (route) => {
    if (new URL(route.request().url()).searchParams.get('page') === '2')
      await transfer.promise;
    await route.continue();
  });
  await navigation.getByRole('button', { name: 'Siguiente' }).click();
  try {
    await expect(navigation).toHaveAttribute('aria-busy', 'true');
    await expect(
      navigation.getByRole('button', { name: 'Siguiente' }),
    ).toBeDisabled();
    await expect(navigation.getByRole('combobox')).toBeDisabled();
  } finally {
    transfer.resolve();
  }
  await expect(page.getByText('Mostrando 26 de 26 clientes')).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(
    page.getByRole('button', { name: 'Última página' }),
  ).toBeDisabled();
  await page.getByRole('button', { name: 'Primera página' }).click();
  await expect(page.getByText('Mostrando 1–25 de 26 clientes')).toBeVisible();
  await page.getByRole('combobox', { name: 'Clientes por página' }).click();
  await page.getByRole('option', { name: '50', exact: true }).click();
  await expect(page.getByText('Mostrando 1–26 de 26 clientes')).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(27);
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(navigation.getByText('Página 1 de 1')).toBeVisible();
  await expect(
    navigation.getByRole('button', { name: 'Anterior' }),
  ).toBeDisabled();
  await expect(
    navigation.getByRole('button', { name: 'Siguiente' }),
  ).toBeDisabled();
  const mobileSize = navigation.getByRole('combobox', {
    name: 'Clientes por página',
  });
  await expect(mobileSize).toHaveCSS('min-block-size', '48px');
  await mobileSize.click();
  const options = navigation.getByRole('listbox');
  await expect(options).toHaveCSS('position', 'static');
  const next = navigation.getByRole('button', { name: 'Siguiente' });
  await expect(next).toHaveCSS('min-height', '48px');
  const bounds = await options.boundingBox();
  const nextBounds = await next.boundingBox();
  expect(bounds && nextBounds && bounds.y + bounds.height <= nextBounds.y).toBe(
    true,
  );
  await options.getByRole('option', { name: '25', exact: true }).click();
  await expect(navigation.getByText('Página 1 de 2')).toBeVisible();
  await next.click();
  await expect(navigation.getByText('Página 2 de 2')).toBeVisible();
});
