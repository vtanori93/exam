import { afterEach, expect, it, vi } from 'vitest';
import {
  recordBrowser,
  recordBrowserDrop,
} from '../../src/lib/server/telemetry';
import {
  browserEventLimit,
  browserValueLimit,
} from '../../src/lib/shared/browser-events';
import { POST } from '../../src/routes/api/telemetry/+server';
import { eventFor } from './fixtures/request-event';

vi.mock(import('../../src/lib/server/telemetry.ts'), () => ({
  recordBrowser: vi.fn(),
  recordBrowserDrop: vi.fn(),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function submit(body?: string, origin = 'https://portal.test') {
  const request = new Request('https://portal.test/api/telemetry', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: body ?? null,
  });
  return Promise.resolve(POST(eventFor(request, '/api/telemetry')));
}

const general = { kind: 'js_error', sample: 'laboratory' };

it.each([
  undefined,
  'invalid-json',
  '[]',
  JSON.stringify({ ...general, kind: 5 }),
  JSON.stringify({ ...general, kind: 'unknown' }),
  JSON.stringify({ ...general, sample: 5 }),
  JSON.stringify({ ...general, sample: 'invalid' }),
  JSON.stringify({ ...general, viewport: 'invalid' }),
  JSON.stringify({ ...general, input: 'invalid' }),
  JSON.stringify({ ...general, browser: 'invalid' }),
  JSON.stringify({ ...general, extra: 'private' }),
  JSON.stringify({ ...general, operation: 'login' }),
  JSON.stringify({ ...general, value: 1 }),
  JSON.stringify({ kind: 'LCP', sample: general.sample, value: -1 }),
  JSON.stringify({
    kind: 'LCP',
    sample: general.sample,
    value: browserValueLimit + 1,
  }),
  JSON.stringify({ kind: 'LCP', sample: general.sample, value: 'fast' }),
  JSON.stringify({
    kind: 'task_completed',
    sample: general.sample,
    operation: 'unknown',
  }),
])('rechaza telemetría fuera del contrato (%j)', async (body) => {
  expect((await submit(body)).status).toBe(422);
  expect(recordBrowser).not.toHaveBeenCalled();
});

it('rechaza eventos de otro origen o con cuerpo por encima del límite', async () => {
  expect(
    (await submit(JSON.stringify(general), 'https://else.test')).status,
  ).toBe(403);
  expect((await submit('x'.repeat(browserEventLimit + 1))).status).toBe(413);
  expect(recordBrowser).not.toHaveBeenCalled();
});

it('conserva el rechazo por tamaño aunque falle la cancelación del flujo', async () => {
  const cancel = vi.fn(() =>
    Promise.reject(new Error('Transporte interrumpido')),
  );
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(browserEventLimit + 1));
    },
    cancel,
  });
  const origin = 'https://portal.test';
  const headers = { Origin: origin, 'Content-Type': 'application/json' };
  const init = {
    method: 'POST',
    headers,
    body: stream,
    duplex: 'half',
  } as const;
  const request = new Request(origin + '/api/telemetry', init);
  const response = await POST(eventFor(request, '/api/telemetry'));
  expect(response.status).toBe(413);
  expect(cancel).toHaveBeenCalledOnce();
  expect(recordBrowser).not.toHaveBeenCalled();
});

it('registra solo dimensiones autorizadas y asigna valores predeterminados', async () => {
  expect((await submit(JSON.stringify(general))).status).toBe(204);
  expect(recordBrowser).toHaveBeenCalledWith(
    'js_error',
    general.sample,
    {
      viewport: 'unknown',
      input: 'unknown',
      browser: 'unknown',
    },
    undefined,
  );

  const task = {
    kind: 'task_completed',
    sample: general.sample,
    operation: 'login',
    viewport: 'compact',
    input: 'coarse',
    browser: 'chromium',
    value: 42,
  };
  expect((await submit(JSON.stringify(task))).status).toBe(204);
  expect(recordBrowser).toHaveBeenCalledWith(
    'task_completed',
    general.sample,
    {
      operation: 'login',
      viewport: 'compact',
      input: 'coarse',
      browser: 'chromium',
    },
    42,
  );
});

it('aplica la cuota por grupo y la restablece tras la ventana', async () => {
  const now = Date.now() + 60000;
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
  const body = JSON.stringify(general);
  const responses = await Promise.all(
    Array.from({ length: 24 }, () => submit(body)),
  );
  expect(responses.every((response) => response.status === 204)).toBe(true);
  const limited = await submit(body);
  expect(limited.status).toBe(429);
  expect(limited.headers.get('Retry-After')).toBe('60');
  expect(recordBrowserDrop).toHaveBeenCalledWith('errors');

  const vital = JSON.stringify({
    kind: 'LCP',
    sample: general.sample,
    value: 90,
  });
  expect((await submit(vital)).status).toBe(204);
  clock.mockReturnValue(now + 60000);
  expect((await submit(body)).status).toBe(204);
});
