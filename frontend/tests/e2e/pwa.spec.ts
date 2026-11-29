import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.use({ serviceWorkers: 'allow' });

test('ofrece instalación de escritorio y se recupera de una pérdida de conexión', async ({
  browserName,
  context,
  page,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Chromium comprueba la instalación por CDP.',
  );
  await page.goto('/login');
  await page.waitForFunction(
    () => navigator.serviceWorker.controller?.state === 'activated',
  );
  const manifest = page.locator('link[rel="manifest"]');
  await expect(manifest).toHaveAttribute('href', /manifest\.webmanifest$/);
  const href = await manifest.getAttribute('href');
  if (!href) throw new Error('Falta la ruta del manifiesto.');
  const response = await page.request.get(new URL(href, page.url()).href);
  expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']).toContain(
    'application/manifest+json',
  );
  expect(await response.json()).toMatchObject({
    id: '/',
    name: 'Nexo Clientes',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    icons: [
      { src: '/icons/app-192.png', sizes: '192x192' },
      { src: '/icons/app-512.png', sizes: '512x512' },
    ],
  });

  const devtools = await context.newCDPSession(page);
  try {
    await expect
      .poll(() => devtools.send('Page.getInstallabilityErrors'))
      .toMatchObject({ installabilityErrors: [] });
  } finally {
    await devtools.detach();
  }

  const password = readFileSync(
    process.env.E2E_PASSWORD_FILE ?? '/tmp/customer-e2e-password',
    'utf8',
  ).trimEnd();
  await page.getByRole('button', { name: 'Mostrar contraseña' }).waitFor();
  await page
    .getByLabel('Usuario')
    .fill(process.env.E2E_PWA_USERNAME ?? process.env.E2E_USERNAME ?? '');
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  const customers = page.getByRole('heading', {
    name: 'Clientes',
    exact: true,
  });
  await expect(customers).toBeVisible();

  await context.setOffline(true);
  try {
    const unavailable = await page.goto('/?offline-test=1');
    expect(unavailable?.status()).toBe(503);
    expect(unavailable?.headers()['cache-control']).toBe('no-store');
    await expect(
      page.getByRole('heading', { name: 'Sin conexión' }),
    ).toBeVisible();
    expect(
      await page.evaluate(() =>
        fetch('/api/health').then(
          () => false,
          () => true,
        ),
      ),
    ).toBe(true);
    await expect(customers).toHaveCount(0);
    expect(await page.evaluate(() => caches.keys())).toEqual([]);
  } finally {
    await context.setOffline(false);
  }

  await page.getByRole('link', { name: 'Reintentar conexión' }).click();
  await expect(customers).toBeVisible();
});
