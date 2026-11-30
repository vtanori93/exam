import { isRecord } from '../../src/lib/shared/problem';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const matrix = [
  [320, 568],
  [360, 800],
  [390, 844],
  [430, 932],
  [768, 1024],
  [820, 1180],
  [1024, 768],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
] as const;

async function signIn(page: Page) {
  await page.goto('/login');
  await expect(
    page.getByRole('button', { name: 'Mostrar contraseña' }),
  ).toBeVisible();
  await page.getByLabel('Usuario').fill(process.env.E2E_USERNAME ?? '');
  await page
    .getByLabel('Contraseña', { exact: true })
    .fill(
      readFileSync(
        process.env.E2E_PASSWORD_FILE ?? '/tmp/customer-e2e-password',
        'utf8',
      ).trimEnd(),
    );
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await page.getByRole('heading', { name: 'Clientes', exact: true }).waitFor();
}

async function noOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}

async function seedCustomer(
  page: Page,
  name: string,
  email = 'visual-' + randomUUID().replaceAll('-', '') + '@example.com',
) {
  const headers = { Origin: new URL(page.url()).origin };
  const created = await page.request.post('/api/customers', {
    headers,
    data: {
      name,
      email,
    },
  });
  expect(created.status()).toBe(201);
  const reply: unknown = await created.json();
  const body =
    isRecord(reply) && reply.success === true ? reply.data : undefined;
  if (!isRecord(body) || typeof body.id !== 'string')
    throw new Error('La API devolvió un identificador inválido.');
  return body.id;
}

test('responsive matrix keeps portal routes and selection inside the viewport', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(90000);
  await page.route('**/api/telemetry', (route) => route.abort());
  await signIn(page);
  const id = await seedCustomer(
    page,
    'Cliente de distribución con nombre excepcionalmente largo ' +
      'ABC'.repeat(15),
  );
  const guest = await browser.newContext(baseURL ? { baseURL } : {});
  await guest.route('**/api/telemetry', (route) => route.abort());
  const guestPage = await guest.newPage();
  for (const [width, height] of matrix) {
    await guestPage.setViewportSize({ width, height });
    await guestPage.goto('/login');
    await expect(guestPage.getByRole('banner')).toContainText('Nexo Clientes');
    await expect(guestPage.getByRole('contentinfo')).toContainText(
      'Todos los derechos reservados.',
    );
    await expect(
      guestPage.getByRole('button', { name: 'Ingresar' }),
    ).toBeVisible();
    await expect(guestPage.getByRole('main')).toHaveCSS('padding', '24px');
    await noOverflow(guestPage);
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'Clientes', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('main')).toHaveCSS('padding', '24px');
    if (width === 320) {
      const menu = page.getByRole('button', { name: 'Abrir navegación' });
      await menu.click();
      const drawer = page.getByRole('dialog', { name: 'Navegación principal' });
      await expect(
        drawer.getByRole('link', { name: 'Directorio' }),
      ).toHaveAttribute('aria-current', 'page');
      await expect(
        drawer.getByRole('link', { name: 'Catálogo de componentes' }),
      ).toHaveCount(0);
      await expect(
        drawer.getByRole('link', { name: 'API', exact: true }),
      ).toHaveCount(0);
      await expect(drawer.getByRole('link', { name: 'Perfil' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
      await expect(menu).toBeFocused();
      const detail = page.getByRole('link', {
        name: /^Ver detalle de Cliente de distribución/,
      });
      await detail.scrollIntoViewIfNeeded();
      await expect(detail).toBeInViewport();
      await expect(detail).toHaveCSS('min-height', '48px');
      const directory = page.getByRole('table', {
        name: 'Listado de clientes',
      });
      await expect(directory).toHaveCSS('display', 'grid');
      await expect(directory.getByRole('rowheader').first()).toContainText(
        'Cliente de distribución',
      );
      const status = directory.getByRole('combobox', {
        name: /^Nuevo estado de Cliente de distribución/,
      });
      await status.scrollIntoViewIfNeeded();
      await expect(status).toBeInViewport();
      await expect(status).toHaveCSS('min-height', '48px');
      await expect(menu).toBeInViewport();
      await noOverflow(page);
    }
    if (width === 1280) {
      const navigation = page.getByRole('navigation', {
        name: 'Navegación principal',
      });
      const collapse = page.getByRole('button', {
        name: 'Contraer menú lateral',
      });
      await expect(
        navigation.getByRole('link', { name: 'API', exact: true }),
      ).toHaveCount(0);
      await expect(
        navigation.getByRole('link', { name: 'Catálogo de componentes' }),
      ).toHaveCount(0);
      await collapse.click({ trial: true });
      await collapse.press('Enter');
      const expand = page.getByRole('button', {
        name: 'Expandir menú lateral',
      });
      await expect(expand).toBeFocused();
      await expect(expand).toHaveAttribute('aria-expanded', 'false');
      const directory = navigation.getByRole('link', { name: 'Directorio' });
      await expect(directory.locator('.nav-label')).toBeHidden();
      await expect(directory.locator('.material-icon')).toBeVisible();
      await noOverflow(page);
      const search = page.getByRole('searchbox', { name: 'Buscar' });
      await expect(search).toHaveCSS('font-family', /^Candara/);
      await expect(search).toHaveCSS('font-weight', '400');
      await search.click({ trial: true });
      await search.focus();
      await expect(search).toBeFocused();
      await expect(search).toHaveCSS('box-shadow', 'none');
      await expect(search).toHaveCSS('outline-offset', '-2px');
      await expect(
        page.getByRole('combobox', {
          name: /^Nuevo estado de Cliente de distribución/,
        }),
      ).toHaveCSS('font-weight', '400');
      await expand.click({ trial: true });
      await expand.press('Space');
      await expect(collapse).toBeFocused();
      await expect(
        navigation.getByRole('link', { name: 'Directorio' }),
      ).toBeVisible();
      const profile = navigation.getByRole('link', { name: 'Perfil' });
      await expect(profile.locator('.material-icon.person')).toBeVisible();
      await profile.click();
      await expect(profile).toHaveAttribute('aria-current', 'page');
      await expect(
        page.getByRole('combobox', { name: 'Idioma' }),
      ).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Cerrar sesión' }),
      ).toBeVisible();
      await noOverflow(page);
      await directory.click();
      await expect(directory).toHaveAttribute('aria-current', 'page');
    }
    if (width === 1920) {
      const panel = page.getByRole('region', { name: 'Directorio' });
      await expect(panel).toHaveCSS('padding', '24px');
      const margins = await panel.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const sidebar = document
          .querySelector('.sidebar')
          ?.getBoundingClientRect();
        return {
          left: bounds.left - (sidebar?.right ?? 0),
          right: document.documentElement.clientWidth - bounds.right,
        };
      });
      expect(margins).toEqual({ left: 24, right: 24 });
    }
    const filter = page.getByRole('combobox', { name: 'Estado', exact: true });
    await expect(filter).toHaveAttribute('aria-expanded', 'false');
    await filter.click();
    await expect(page.getByRole('listbox')).toBeVisible();
    const popup = await page.getByRole('listbox').boundingBox();
    expect(
      popup &&
        popup.x >= 0 &&
        popup.x + popup.width <= width &&
        popup.y >= 0 &&
        popup.y + popup.height <= height,
    ).toBe(true);
    await page.keyboard.press('Escape');
    await expect(filter).toBeFocused();
    if (width === 320) {
      await page.getByRole('link', { name: 'Nuevo cliente' }).click();
      await expect(
        page.getByRole('heading', { name: 'Nuevo cliente' }),
      ).toBeInViewport();
      await expect(page.getByRole('main')).toHaveCSS('padding', '24px');
      await page.setViewportSize({ width: 568, height: 320 });
      await page.getByLabel('Nombre', { exact: true }).fill('Borrador móvil');
      await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue(
        'Borrador móvil',
      );
      await page.setViewportSize({ width, height });
    }
    await noOverflow(page);
    await page.goto('/customers/' + id);
    await expect(
      page.getByRole('link', { name: 'Editar estado' }),
    ).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Activo' })).toHaveCount(0);
    if ([320, 768, 1440].includes(width)) {
      await page.getByRole('link', { name: 'Editar estado' }).click();
      await expect(page).toHaveURL(/\/edit$/);
      await expect(page.getByRole('main')).toHaveCSS('padding', '24px');
      await noOverflow(page);
      await page
        .getByRole('radio', { name: width === 768 ? 'Bloqueado' : 'Activo' })
        .check();
      await page.getByRole('button', { name: 'Guardar estado' }).click();
      await page.getByRole('button', { name: 'Confirmar cambio' }).click();
      const saved = page.getByRole('dialog', { name: 'Operación completada' });
      await expect(saved).toContainText('Estado actualizado.');
      await saved.getByRole('button', { name: 'Cerrar' }).click();
    }
    await noOverflow(page);
    await page.goto('/docs');
    await expect(
      page.getByRole('heading', { name: 'Documentación de la API' }),
    ).toBeVisible();
    await expect(page.locator('.docs-page')).toHaveCSS('padding', '24px');
    await noOverflow(page);
  }
  await guest.close();
});

test('accessibility checks labels, keyboard and contrast', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/login');
  const audit = (scope?: string, target = page) => {
    const builder = new AxeBuilder({ page: target })
      .setLegacyMode(browserName === 'firefox')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']);
    if (scope) builder.include(scope);
    return builder.analyze();
  };
  expect((await audit()).violations).toEqual([]);
  await expect(
    page.getByPlaceholder('Tu nombre de usuario', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByPlaceholder('Tu contraseña', { exact: true }),
  ).toBeVisible();
  const password = page.getByLabel('Contraseña', { exact: true });
  await expect(page.getByRole('button', { name: 'Ingresar' })).toHaveText(
    'Ingresar',
  );
  const show = page.getByRole('button', { name: 'Mostrar contraseña' });
  await expect(show.locator('.visibility[aria-hidden="true"]')).toBeVisible();
  await show.click();
  await expect(password).toHaveAttribute('type', 'text');
  const hide = page.getByRole('button', { name: 'Ocultar contraseña' });
  await expect(
    hide.locator('.visibility_off[aria-hidden="true"]'),
  ).toBeVisible();
  await hide.click();
  await expect(password).toHaveAttribute('type', 'password');
  await signIn(page);
  await seedCustomer(page, 'Cliente para accesibilidad');
  await page.goto('/components');
  await expect(page).toHaveURL(/\/$/);
  const select = page.getByRole('combobox', { name: 'Estado', exact: true });
  await expect(select).toHaveAttribute('aria-expanded', 'false');
  await select.click({ trial: true });
  await page.mouse.move(0, 0);
  await select.focus();
  await expect(select).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(select).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('End');
  const blocked = page.getByRole('option', { name: 'Bloqueados', exact: true });
  await expect(blocked).toHaveClass(/pointed/);
  expect((await audit('[role=listbox]')).violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(select).toBeFocused();
  await expect(select).toHaveAttribute('aria-expanded', 'false');
  const enlarged = await page.context().newPage();
  try {
    await enlarged.setViewportSize({ width: 320, height: 568 });
    await enlarged.goto('/components');
    await enlarged.addStyleTag({ content: 'html { font-size: 200%; }' });
    await noOverflow(enlarged);
    expect((await audit(undefined, enlarged)).violations).toEqual([]);
  } finally {
    await enlarged.close();
  }
});

test('cambia el idioma del portal sin recargar y recuerda la preferencia', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/login');
  await page.getByRole('button', { name: 'Mostrar contraseña' }).waitFor();
  await page.getByLabel('Usuario').fill('borrador');
  let navigations = 0;
  page.on('framenavigated', () => navigations++);
  const language = page.getByRole('combobox', { name: 'Idioma' });
  await expect(language).toContainText('ES');
  await expect(language).toHaveCSS('min-block-size', '48px');
  await language.click();
  await noOverflow(page);
  const spanish = page.getByRole('option', { name: 'Español (MX)' });
  const english = page.getByRole('option', { name: 'English (MX)' });
  const spanishFlag = new URL('flags/mx.png', page.url()).href;
  const englishFlag = new URL('flags/us.png', page.url()).href;
  await expect(spanish.locator('img')).toHaveJSProperty('src', spanishFlag);
  await expect(english.locator('img')).toHaveJSProperty('src', englishFlag);
  await expect(language.locator('img')).toHaveJSProperty('src', spanishFlag);
  await english.click();
  await expect(
    page.getByRole('combobox', { name: 'Language' }).locator('img'),
  ).toHaveJSProperty('src', englishFlag);
  await expect(page.getByRole('combobox', { name: 'Language' })).toContainText(
    'EN',
  );
  await expect(page.getByRole('combobox', { name: 'Language' })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByLabel('Username')).toHaveValue('borrador');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-MX');
  expect(navigations).toBe(0);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Language' }).click();
  await page.getByRole('option', { name: 'Español (MX)' }).click();
  await expect(
    page.getByRole('heading', { name: 'Iniciar sesión' }),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es-MX');
});

test('browser telemetry sanitizes JavaScript errors before transmission', async ({
  page,
}) => {
  await signIn(page);
  await expect(
    page.getByRole('combobox', { name: 'Estado', exact: true }),
  ).toHaveAttribute('aria-expanded', 'false');
  let status = 0;
  for (let index = 0; index <= 64; index++) {
    const result = await page.request.post('/api/telemetry', {
      headers: { Origin: new URL(page.url()).origin },
      data: { kind: 'navigation_client', sample: 'laboratory' },
    });
    status = result.status();
  }
  expect(status).toBe(429);
  const response = page.waitForResponse(
    (event) =>
      new URL(event.url()).pathname === '/api/telemetry' &&
      event.request().postData()?.includes('"kind":"js_error"') === true,
  );
  await page.evaluate(() =>
    window.dispatchEvent(
      new ErrorEvent('error', { message: 'synthetic-secret-message' }),
    ),
  );
  const captured = await response;
  expect(captured.status()).toBe(204);
  expect(captured.request().postDataJSON()).toMatchObject({
    kind: 'js_error',
    sample: 'laboratory',
  });
  expect(captured.request().postData()).not.toContain(
    'synthetic-secret-message',
  );
});

test('informa desbordamiento en una vista táctil sin afectar el portal', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    ...(baseURL ? { baseURL } : {}),
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  try {
    const page = await context.newPage();
    await page.route('**/api/telemetry', (route) =>
      route.fulfill({ status: 204 }),
    );
    await page.goto('/login');
    await page.getByRole('button', { name: 'Mostrar contraseña' }).tap();
    await expect(
      page.getByLabel('Contraseña', { exact: true }),
    ).toHaveAttribute('type', 'text');
    const detected = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/telemetry') &&
        response
          .request()
          .postData()
          ?.includes('"kind":"horizontal_overflow"') === true,
    );
    await page.addStyleTag({ content: 'body { min-width: 680px; }' });
    await page.setViewportSize({ width: 400, height: 844 });
    const response = await detected;
    expect(response.status()).toBe(204);
    expect(response.request().postDataJSON()).toMatchObject({
      kind: 'horizontal_overflow',
      sample: 'laboratory',
      viewport: 'compact',
      input: 'coarse',
    });
  } finally {
    await context.close();
  }
});

test('visual directory remains stable and uses local Candara', async ({
  page,
  browserName,
}) => {
  if (browserName === 'chromium') {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const [width, height] of [
      [320, 568],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto('/login');
      await expect(
        page.getByRole('button', { name: 'Mostrar contraseña' }),
      ).toBeVisible();
      await expect(page).toHaveScreenshot(`login-${width}.png`, {
        fullPage: true,
        animations: 'disabled',
        maxDiffPixelRatio: 0.004,
      });
    }
  }
  await signIn(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const name = 'Referencia visual';
  const email = 'directory-visual@example.com';
  const id = await seedCustomer(page, name, email);
  const timestamp = '2026-01-01T12:00:00Z';
  await page.route(
    (url) =>
      url.pathname === '/api/customers' &&
      url.searchParams.get('search') === name,
    (route) =>
      route.fulfill({
        json: {
          success: true,
          data: [{ id, name, email, status: 'PENDING', created_at: timestamp }],
          error: null,
          meta: {
            request_id: 'a'.repeat(32),
            trace_id: null,
            timestamp,
            pagination: {
              page: 1,
              page_size: 25,
              total_items: 1,
              total_pages: 1,
              has_next: false,
              has_previous: false,
            },
          },
        },
      }),
  );
  const assets: string[] = [];
  page.on('response', (response) => {
    if (response.url().includes('.ttf') && response.ok())
      assets.push(response.url());
  });
  for (const [width, height] of [
    [320, 568],
    [768, 1024],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const search = page.getByRole('searchbox', { name: 'Buscar' });
    await search.fill(name);
    await search.blur();
    const directory = page.getByRole('table', { name: 'Listado de clientes' });
    await expect(directory.getByRole('rowheader')).toHaveText([name]);
    await expect(directory.locator('time')).toHaveAttribute(
      'datetime',
      timestamp,
    );
    expect(
      await page.evaluate(async () => {
        const faces = await Promise.all(
          [400, 700].map((weight) =>
            document.fonts.load(weight + ' 16px Candara'),
          ),
        );
        return (
          getComputedStyle(document.documentElement).fontFamily.startsWith(
            'Candara',
          ) &&
          faces.every((result) =>
            result.some((face) => face.status === 'loaded'),
          )
        );
      }),
    ).toBe(true);
    const icon = page.locator('.leading .material-icon.search');
    await expect(icon).toHaveAttribute('aria-hidden', 'true');
    await expect(icon).toHaveCSS('font-family', '"Material Symbols Outlined"');
    expect(
      await page.evaluate(async () => {
        const loaded = await document.fonts.load(
          '400 18px "Material Symbols Outlined"',
          '\uef7a',
        );
        return loaded.some((font) => font.status === 'loaded');
      }),
    ).toBe(true);
    if (browserName === 'chromium') {
      await expect(
        page.getByRole('progressbar', { name: 'Actividad del portal' }),
      ).toBeHidden();
      await expect(directory).toHaveScreenshot('directory-' + width + '.png', {
        animations: 'disabled',
        maxDiffPixelRatio: 0.004,
      });
    }
  }
  expect(
    new Set(
      assets.filter(
        (font) => new URL(font).origin === new URL(page.url()).origin,
      ),
    ).size,
  ).toBe(2);
});

test('los botones dan retroalimentación al mantenerlos pulsados', async ({
  page,
}) => {
  await page.goto('/login');
  await expect(
    page.getByRole('button', { name: 'Mostrar contraseña' }),
  ).toBeVisible();
  const primary = page.getByRole('button', { name: 'Ingresar' });
  await expect(primary).toBeDisabled();
  await page.getByLabel('Usuario').fill('   ');
  await page
    .getByLabel('Contraseña', { exact: true })
    .fill('synthetic-password');
  await expect(primary).toBeDisabled();
  await page.getByLabel('Usuario').fill('synthetic@example.com');
  await expect(primary).toBeEnabled();
  for (const name of ['Ingresar', 'Mostrar contraseña']) {
    const control = page.getByRole('button', { name, exact: true });
    await control.hover();
    await page.mouse.down();
    try {
      await expect(control).toHaveCSS('transform', /^matrix\(0\.98,/);
      await expect(control).toHaveCSS('box-shadow', 'none');
    } finally {
      await page.mouse.move(0, 0);
      await page.mouse.up();
    }
    await expect(control).toHaveCSS('transform', 'none');
  }
  await primary.dispatchEvent('pointerdown', {
    pointerType: 'touch',
    pointerId: 10,
    button: 0,
  });
  await expect(primary).toHaveCSS('transform', /^matrix\(0\.98,/);
  await primary.dispatchEvent('pointercancel', { pointerId: 10 });
  await expect(primary).toHaveCSS('transform', 'none');
});

test('mantiene un indicador mientras haya solicitudes pendientes', async ({
  page,
}) => {
  await page.goto('/login');
  await expect(
    page.getByRole('button', { name: 'Mostrar contraseña' }),
  ).toBeVisible();
  const indicator = page.getByRole('progressbar', {
    name: 'Actividad del portal',
  });
  await expect(indicator).toBeHidden();
  const username = page.getByLabel('Usuario');
  await username.focus();
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  await page.route('**/api/activity-test/first', async (route) => {
    await first.promise;
    await route.fulfill({ json: { ok: true } });
  });
  await page.route('**/api/activity-test/second', async (route) => {
    await second.promise;
    await route.abort();
  });

  const reply = page.waitForResponse('**/api/activity-test/first');
  const requests = page.evaluate(async () =>
    Promise.allSettled([
      fetch('/api/activity-test/first'),
      fetch('/api/activity-test/second'),
    ]).then((results) => results.map(({ status }) => status)),
  );
  try {
    await expect(indicator).toBeVisible();
    await expect(indicator).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(indicator.getByText('Procesando…')).toBeVisible();
    await expect(page.locator('.page-content')).toHaveAttribute('inert', '');
    const icon = indicator.locator('img');
    await expect(icon).toHaveCSS('animation-name', /activity-color/);
    await expect(icon).toHaveCSS('filter', /^brightness\(/);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(icon).toHaveCSS('animation-name', 'none');
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 640 });
      const bounds = await indicator.boundingBox();
      const content = await indicator
        .locator('.activity-content')
        .boundingBox();
      expect(bounds).toEqual({ x: 0, y: 0, width, height: 640 });
      expect((content?.x ?? 0) + (content?.width ?? 0) / 2).toBeCloseTo(
        width / 2,
        0,
      );
      expect((content?.y ?? 0) + (content?.height ?? 0) / 2).toBeCloseTo(
        320,
        0,
      );
    }
    first.resolve();
    await reply;
    await expect(indicator).toBeVisible();
    second.resolve();
    await expect(requests).resolves.toEqual(['fulfilled', 'rejected']);
    await expect(indicator).toBeHidden();
    await expect(username).toBeFocused();
  } finally {
    first.resolve();
    second.resolve();
  }
});

test('mantiene el diálogo activo arriba de la actividad de la página', async ({
  page,
}) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Mostrar contraseña' }).waitFor();
  await page.getByLabel('Usuario').fill('invalid-dialog@example.test');
  await page
    .getByLabel('Contraseña', { exact: true })
    .fill('synthetic-password');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  const dialog = page.getByRole('alertdialog');
  const close = dialog.getByRole('button', { name: 'Cerrar' });
  await expect(close).toBeFocused();

  const finish = Promise.withResolvers<void>();
  await page.route('**/api/activity-test/dialog', async (route) => {
    await finish.promise;
    await route.fulfill({ json: { ok: true } });
  });
  const started = page.waitForRequest('**/api/activity-test/dialog');
  const request = page.evaluate(() =>
    fetch('/api/activity-test/dialog').then(({ ok }) => ok),
  );
  try {
    await started;
    const indicator = page.getByRole('progressbar', {
      name: 'Actividad del portal',
    });
    await expect(indicator).toBeHidden();
    await expect(close).toBeFocused();
    await close.click();
    await expect(indicator).toBeVisible();
    finish.resolve();
    await expect(request).resolves.toBe(true);
    await expect(indicator).toBeHidden();
  } finally {
    finish.resolve();
  }
});
