import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type * as Vitals from 'web-vitals';

const vitalCallbacks = vi.hoisted(() => ({
  onLCP: vi.fn<typeof Vitals.onLCP>(),
  onCLS: vi.fn<typeof Vitals.onCLS>(),
  onINP: vi.fn<typeof Vitals.onINP>(),
}));

vi.mock(import('web-vitals'), () => ({
  ...vitalCallbacks,
}));

beforeEach(() => vi.resetModules());

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function browserEnvironment({
  userAgent,
  webdriver,
  width,
  pointer,
}: {
  userAgent: string;
  webdriver: boolean;
  width: number;
  pointer: 'coarse' | 'fine' | 'other';
}) {
  const browser = new EventTarget();
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response());
  vi.stubGlobal('window', browser);
  vi.stubGlobal('navigator', { userAgent, webdriver });
  vi.stubGlobal('innerWidth', width);
  const root = { scrollWidth: width, clientWidth: width };
  vi.stubGlobal('document', { documentElement: root });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === `(pointer: ${pointer})`,
  }));
  vi.stubGlobal('fetch', fetcher);

  function report(index: number): unknown {
    const [url, init] = fetcher.mock.calls[index] ?? [];
    expect(url).toBe('/api/telemetry');
    expect(init).toMatchObject({
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
    });
    if (typeof init?.body !== 'string') throw new Error('Falta el evento.');
    return JSON.parse(init.body);
  }

  return { browser, fetcher, report, root };
}

it.each([
  ['Chromium', 320, 'coarse', 'chromium', 'compact'],
  ['Firefox', 900, 'fine', 'firefox', 'medium'],
  ['AppleWebKit', 1440, 'other', 'webkit', 'wide'],
  ['UnknownBrowser', 1440, 'fine', 'other', 'wide'],
] as const)(
  'solo transmite dimensiones permitidas para %s',
  async (userAgent, width, pointer, browser, viewport) => {
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    const environment = browserEnvironment({
      userAgent,
      webdriver: false,
      width,
      pointer,
    });
    const { observeBrowser, reportBrowser } =
      await import('../../src/lib/shared/presentation/browser-telemetry');

    reportBrowser('navigation_client');
    expect(environment.fetcher).not.toHaveBeenCalled();
    const stop = observeBrowser();
    expect(environment.report(0)).toEqual({
      kind: 'navigation_document',
      sample: 'user',
      input: pointer,
      browser,
      viewport,
    });
    const noop = observeBrowser();
    noop();
    environment.browser.dispatchEvent(
      Object.assign(new Event('pageshow'), { persisted: false }),
    );
    expect(environment.fetcher).toHaveBeenCalledTimes(1);
    environment.browser.dispatchEvent(
      Object.assign(new Event('pageshow'), { persisted: true }),
    );
    environment.browser.dispatchEvent(
      Object.assign(new Event('error'), { message: 'Dato privado.' }),
    );
    environment.browser.dispatchEvent(new Event('unhandledrejection'));
    expect(environment.report(1)).toMatchObject({
      kind: 'navigation_restored',
    });
    expect(environment.report(2)).toEqual({
      kind: 'js_error',
      sample: 'user',
      input: pointer,
      browser,
      viewport,
    });
    expect(environment.report(3)).toMatchObject({
      kind: 'unhandled_rejection',
    });
    stop();
    environment.browser.dispatchEvent(new Event('error'));
    reportBrowser('navigation_client');
    expect(environment.fetcher).toHaveBeenCalledTimes(4);
  },
);

it('reporta vitales y resultados de tareas sin interrumpir la interfaz', async () => {
  const environment = browserEnvironment({
    userAgent: 'Chromium',
    webdriver: true,
    width: 1280,
    pointer: 'fine',
  });
  const { observeBrowser, reportTask } =
    await import('../../src/lib/shared/presentation/browser-telemetry');
  const stop = observeBrowser();
  expect(environment.report(0)).toMatchObject({ sample: 'laboratory' });
  await vi.waitFor(() => expect(vitalCallbacks.onINP).toHaveBeenCalledOnce());
  const readings = {
    id: 'synthetic-metric',
    navigationId: 0,
    navigationType: 'navigate',
    rating: 'good',
  } as const;
  vitalCallbacks.onLCP.mock.calls[0]?.[0]({
    ...readings,
    entries: [],
    name: 'LCP',
    value: 120,
    delta: 120,
  });
  vitalCallbacks.onCLS.mock.calls[0]?.[0]({
    ...readings,
    entries: [],
    name: 'CLS',
    value: 0.05,
    delta: 0.05,
  });
  vitalCallbacks.onINP.mock.calls[0]?.[0]({
    ...readings,
    entries: [],
    name: 'INP',
    value: 20,
    delta: 20,
  });
  expect(environment.report(1)).toMatchObject({ kind: 'LCP', value: 120 });
  expect(environment.report(2)).toMatchObject({ kind: 'CLS', value: 0.05 });
  expect(environment.report(3)).toMatchObject({ kind: 'INP', value: 20 });

  vi.spyOn(performance, 'now').mockReturnValue(40);
  reportTask('login', true, 10);
  environment.fetcher.mockRejectedValueOnce(new TypeError('synthetic offline'));
  reportTask('customer-list', false, 20);
  expect(environment.report(4)).toMatchObject({
    kind: 'task_completed',
    operation: 'login',
    value: 30,
  });
  expect(environment.report(5)).toMatchObject({
    kind: 'task_failed',
    operation: 'customer-list',
    value: 20,
  });
  stop();
});

it('limita los eventos sin depender de la respuesta del servidor', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.9);
  const { fetcher } = browserEnvironment({
    userAgent: 'Chromium',
    webdriver: false,
    width: 1280,
    pointer: 'fine',
  });
  const { observeBrowser, reportBrowser } =
    await import('../../src/lib/shared/presentation/browser-telemetry');
  const stop = observeBrowser();
  for (let index = 0; index < 50; index++) reportBrowser('navigation_client');
  expect(fetcher).toHaveBeenCalledTimes(32);
  stop();
});

it('mantiene activa la telemetría si el observador de vitales falla al iniciar', async () => {
  const environment = browserEnvironment({
    userAgent: 'Chromium',
    webdriver: true,
    width: 1280,
    pointer: 'fine',
  });
  vitalCallbacks.onLCP.mockImplementationOnce(() => {
    throw new Error('Observador no disponible.');
  });
  const { observeBrowser, reportBrowser } =
    await import('../../src/lib/shared/presentation/browser-telemetry');
  const stop = observeBrowser();
  await vi.waitFor(() => expect(vitalCallbacks.onLCP).toHaveBeenCalledOnce());
  expect(vitalCallbacks.onCLS).not.toHaveBeenCalled();
  reportBrowser('navigation_client');
  expect(environment.report(1)).toMatchObject({ kind: 'navigation_client' });
  stop();
});

it('registra una sola vez un desbordamiento móvil sin mandar medidas', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.9);
  const { browser, fetcher, report, root } = browserEnvironment({
    userAgent: 'AppleWebKit',
    webdriver: false,
    width: 320,
    pointer: 'coarse',
  });
  const { observeBrowser, reportLayoutOverflow } =
    await import('../../src/lib/shared/presentation/browser-telemetry');
  const stop = observeBrowser();
  root.scrollWidth += 1;
  reportLayoutOverflow();
  expect(fetcher).toHaveBeenCalledOnce();

  root.scrollWidth += 12;
  browser.dispatchEvent(new Event('resize'));
  expect(report(1)).toEqual({
    kind: 'horizontal_overflow',
    sample: 'user',
    viewport: 'compact',
    input: 'coarse',
    browser: 'webkit',
  });
  browser.dispatchEvent(new Event('resize'));
  stop();
  reportLayoutOverflow();
  expect(fetcher).toHaveBeenCalledTimes(2);
});
