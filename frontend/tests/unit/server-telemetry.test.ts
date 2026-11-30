import { afterEach, expect, it, vi } from 'vitest';
import { propagation } from '@opentelemetry/api';
import type * as OpenTelemetry from '@opentelemetry/api';
import {
  incomingRequest,
  outgoingRequest,
  recordBrowser,
  recordBrowserDrop,
} from '../../src/lib/server/telemetry';

const signals = vi.hoisted(() => ({
  emit: vi.fn<(event: { body: string }) => void>(),
  add: vi.fn<(value: number, labels: Record<string, unknown>) => void>(),
  record: vi.fn<(value: number, labels: Record<string, unknown>) => void>(),
}));

vi.mock('@opentelemetry/api', async () => ({
  ...(await vi.importActual<typeof OpenTelemetry>('@opentelemetry/api')),
  logs: { getLogger: () => ({ emit: signals.emit }) },
  metrics: {
    getMeter: () => ({
      createCounter: () => ({ add: signals.add }),
      createHistogram: () => ({ record: signals.record }),
    }),
  },
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('correlaciona HTTP y limita dimensión, identificador y consulta del upstream', async () => {
  const headers = new Headers();
  const parent = '00-' + 'a'.repeat(32) + '-' + 'b'.repeat(16) + '-01';
  vi.spyOn(propagation, 'inject').mockImplementationOnce(
    (_context, carrier) => {
      if (carrier && typeof carrier === 'object')
        Object.assign(carrier, { traceparent: parent });
    },
  );
  const response = new Response(null, {
    headers: { 'X-Request-Id': 'synthetic-request' },
  });
  await expect(
    outgoingRequest(
      '/customers/private-id?search=private-query',
      'TRACE',
      headers,
      () => Promise.resolve(response),
    ),
  ).resolves.toBe(response);
  expect(headers.get('traceparent')).toBe(parent);
  expect(signals.add).toHaveBeenCalledWith(1, {
    method: 'OTHER',
    route: '/customers/{customer_id}',
    status_class: '2xx',
    direction: 'outbound',
  });
  const log = signals.emit.mock.calls[0]?.[0].body;
  expect(log).toContain('synthetic-request');
  expect(log).not.toContain('private-id');
  expect(log).not.toContain('private-query');

  const failure = new Error('Detalle privado');
  await expect(
    outgoingRequest('/health', 'GET', new Headers(), () =>
      Promise.reject(failure),
    ),
  ).rejects.toBe(failure);
  expect(signals.add).toHaveBeenLastCalledWith(1, {
    method: 'GET',
    route: '/health',
    status_class: '5xx',
    direction: 'outbound',
  });
  await expect(
    incomingRequest('/health', 'GET', parent, () =>
      Promise.resolve(new Response()),
    ),
  ).resolves.toMatchObject({ status: 200 });
  expect(signals.add).toHaveBeenLastCalledWith(1, {
    method: 'GET',
    route: '/health',
    status_class: '2xx',
    direction: 'inbound',
  });
});

it('registra muestras, duraciones y cuotas de telemetría del navegador', () => {
  const segment = { viewport: 'compact', input: 'coarse', browser: 'chromium' };
  recordBrowser('js_error', 'laboratory', segment);
  recordBrowser('LCP', 'laboratory', segment, 200);
  recordBrowser(
    'task_completed',
    'laboratory',
    { ...segment, operation: 'login' },
    20,
  );
  recordBrowserDrop('errors');
  expect(signals.add).toHaveBeenCalledTimes(4);
  expect(signals.add).toHaveBeenLastCalledWith(1, { group: 'errors' });
  expect(signals.record).toHaveBeenCalledTimes(2);
  expect(signals.record).toHaveBeenLastCalledWith(
    20,
    expect.objectContaining({ operation: 'login' }),
  );
  expect(signals.emit).toHaveBeenCalledTimes(3);
});
