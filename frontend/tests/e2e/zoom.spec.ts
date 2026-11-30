import { chromium, expect, test } from '@playwright/test';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

declare const chrome: {
  tabs: {
    query(query: { url: string }): Promise<{ id?: number }[]>;
    setZoom(tabId: number, factor: number): Promise<void>;
    getZoom(tabId: number): Promise<number>;
  };
};

test('zoom real de navegador al 400 % mantiene el acceso y el directorio', async ({
  baseURL,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'El ajuste verificable de zoom usa la API de pestañas de Chromium.',
  );
  const folder = mkdtempSync(join(tmpdir(), 'portal-zoom-'));
  const extension = join(folder, 'extension');
  mkdirSync(extension);
  writeFileSync(
    join(extension, 'manifest.json'),
    JSON.stringify({
      manifest_version: 3,
      name: 'Zoom de aceptación',
      version: '1.0.0',
      permissions: ['tabs'],
      background: { service_worker: 'worker.js' },
    }),
  );
  writeFileSync(join(extension, 'worker.js'), '');
  try {
    const context = await chromium.launchPersistentContext(
      join(folder, 'profile'),
      {
        ...(baseURL ? { baseURL } : {}),
        channel: 'chromium',
        viewport: null,
        args: [
          '--window-size=1280,900',
          `--disable-extensions-except=${extension}`,
          `--load-extension=${extension}`,
        ],
      },
    );
    try {
      const worker =
        context.serviceWorkers()[0] ??
        (await context.waitForEvent('serviceworker'));
      const page = context.pages()[0] ?? (await context.newPage());
      await page.goto('/login');
      const initial = await page.evaluate(() => ({
        width: innerWidth,
        ratio: devicePixelRatio,
      }));
      const zoom = await worker.evaluate(async (url) => {
        const tab = (await chrome.tabs.query({ url }))[0]?.id;
        if (tab === undefined)
          throw new Error('No se encontró la pestaña de prueba.');
        await chrome.tabs.setZoom(tab, 4);
        return chrome.tabs.getZoom(tab);
      }, page.url());
      expect(zoom).toBeCloseTo(4, 2);
      await expect
        .poll(() => page.evaluate(() => devicePixelRatio))
        .toBeCloseTo(initial.ratio * 4, 1);
      const verifyReflow = async () => {
        const dimensions = await page.evaluate(() => ({
          viewport: innerWidth,
          content: document.documentElement.scrollWidth,
        }));
        expect(dimensions.viewport).toBeCloseTo(initial.width / 4, 0);
        expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
      };
      await verifyReflow();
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
      await expect(
        page.getByRole('heading', { name: 'Clientes', exact: true }),
      ).toBeVisible();
      await verifyReflow();
      const created = await page.request.post('/api/customers', {
        headers: { Origin: new URL(page.url()).origin },
        data: { name: 'Cliente de zoom', email: 'zoom-customer@example.com' },
      });
      expect(created.status()).toBe(201);
      await page.reload();
      await verifyReflow();
      await page.getByRole('combobox', { name: 'Estado', exact: true }).click();
      await expect(page.getByRole('listbox')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(
        page.getByRole('combobox', { name: 'Estado', exact: true }),
      ).toBeFocused();
    } finally {
      await context.close();
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
