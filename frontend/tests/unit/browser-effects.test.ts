import { afterEach, expect, it, vi } from 'vitest';
import { watchCustomerChanges } from '../../src/lib/modules/customers/infrastructure/events';
import { observeRequests } from '../../src/lib/shared/presentation/activity';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

class Socket extends EventTarget {
  static opened: Socket[] = [];
  readonly close = vi.fn();

  constructor(readonly url: URL) {
    super();
    Socket.opened.push(this);
  }

  message(data: string) {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }

  disconnected(code: number) {
    const event = Object.assign(new Event('close'), { code });
    this.dispatchEvent(event);
  }
}

it('reconecta el canal, solo invalida ante avisos y cancela la reconciliación al salir', () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', {
    location: new URL('https://portal.test/customers'),
  });
  vi.stubGlobal('WebSocket', Socket);
  Socket.opened = [];
  const refresh = vi.fn();
  const dispose = watchCustomerChanges(refresh);

  const [first] = Socket.opened;
  expect(first?.url.href).toBe('wss://portal.test/api/customers/events');
  first?.message('ignored');
  first?.disconnected(1006);
  vi.advanceTimersByTime(999);
  expect(Socket.opened).toHaveLength(1);
  vi.advanceTimersByTime(1);
  const second = Socket.opened[1];
  second?.message('customers.changed');
  expect(refresh).toHaveBeenCalledTimes(1);
  second?.disconnected(1006);
  vi.advanceTimersByTime(1000);
  const third = Socket.opened[2];
  expect(third).toBeDefined();
  third?.disconnected(1008);
  vi.advanceTimersByTime(28000);
  expect(Socket.opened).toHaveLength(3);
  expect(refresh).toHaveBeenCalledTimes(2);

  dispose();
  third?.message('customers.changed');
  third?.disconnected(1006);
  vi.advanceTimersByTime(30000);
  expect(third?.close).toHaveBeenCalledOnce();
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(Socket.opened).toHaveLength(3);
});

it('usa un canal local sin TLS cuando el portal funciona en HTTP', () => {
  vi.stubGlobal('window', { location: new URL('http://localhost:3000/') });
  vi.stubGlobal('WebSocket', Socket);
  Socket.opened = [];
  const stop = watchCustomerChanges(vi.fn());
  expect(Socket.opened[0]?.url.href).toBe(
    'ws://localhost:3000/api/customers/events',
  );
  stop();
});

it('sigue peticiones API, acciones y cargas de datos del mismo origen', async () => {
  const origin = 'https://portal.test';
  const upstream = vi.fn<typeof fetch>().mockResolvedValue(new Response());
  const browser = Object.assign(new EventTarget(), {
    fetch: upstream,
    location: new URL(origin),
  });
  vi.stubGlobal('window', browser);
  vi.stubGlobal('document', { baseURI: origin });
  const finish = vi.fn();
  const begin = vi.fn(() => finish);
  const dispose = observeRequests(begin);
  const tracked = browser.fetch;

  await tracked('/api/customers');
  await tracked(new URL('/customers/__data.json', origin));
  await tracked(
    new Request(new URL('/login', origin), {
      headers: { 'x-sveltekit-action': 'true' },
    }),
  );
  await tracked('https://other.test/api/customers');
  await tracked('/logo.png');
  await tracked('/api/telemetry', { method: 'POST' });
  await tracked('http://[');
  expect(begin).toHaveBeenCalledTimes(3);
  expect(finish).toHaveBeenCalledTimes(3);

  const failure = new Error('synthetic disconnected request');
  upstream.mockRejectedValueOnce(failure);
  await expect(tracked('/api/customers')).rejects.toBe(failure);
  expect(finish).toHaveBeenCalledTimes(4);
  dispose();
  await browser.fetch('/api/customers');
  expect(begin).toHaveBeenCalledTimes(4);
});

it('conserva un transporte nuevo cuando se desmonta el observador de actividad', () => {
  const fetcher = vi.fn<typeof fetch>();
  const browser = Object.assign(new EventTarget(), {
    fetch: fetcher,
    location: new URL('https://portal.test'),
  });
  vi.stubGlobal('window', browser);
  const stop = observeRequests(vi.fn<() => () => void>());
  const replacement = vi.fn<typeof fetch>();
  browser.fetch = replacement;
  stop();
  expect(browser.fetch).toBe(replacement);
});
