import { afterEach, expect, it, vi } from 'vitest';

interface WorkerEvent {
  waitUntil: (promise: Promise<void>) => void;
}

interface WorkerFetch {
  request: Request;
  respondWith: (promise: Promise<Response>) => void;
}

const worker = vi.hoisted(() => {
  const listeners: Partial<{
    install: (event: WorkerEvent) => void;
    activate: (event: WorkerEvent) => void;
    fetch: (event: WorkerFetch) => void;
  }> = {};
  return {
    listeners,
    skipWaiting: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    clients: {
      claim: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    },
    location: new URL('https://portal.test'),
    addEventListener(type: string, listener: (event: never) => void) {
      if (type === 'install' || type === 'activate' || type === 'fetch')
        Object.assign(listeners, { [type]: listener });
    },
  };
});
vi.mock('$app/service-worker', () => ({ self: worker }));

const workerPath = '../../src/service-worker/index.ts';
await import(workerPath);

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function navigation(url: string, method = 'GET') {
  const request = new Request(new URL(url, worker.location), { method });
  Object.defineProperty(request, 'mode', { value: 'navigate' });
  return request;
}

function dispatch(request: Request) {
  const respondWith = vi.fn<WorkerFetch['respondWith']>();
  worker.listeners.fetch?.({ request, respondWith });
  return respondWith;
}

it('activa el worker y toma control de la ventana cuando se actualiza', async () => {
  const waitUntil = vi.fn<WorkerEvent['waitUntil']>();
  worker.listeners.install?.({ waitUntil });
  worker.listeners.activate?.({ waitUntil });
  expect(worker.skipWaiting).toHaveBeenCalledOnce();
  expect(worker.clients.claim).toHaveBeenCalledOnce();
  expect(waitUntil).toHaveBeenCalledTimes(2);
  await Promise.all(waitUntil.mock.calls.map(([promise]) => promise));
});

it('deja que el navegador gestione API, escrituras, archivos y otros orígenes', () => {
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetcher);
  for (const request of [
    navigation('/api'),
    navigation('/api/customers'),
    navigation('/login', 'POST'),
    navigation('https://other.test/login'),
    new Request('https://portal.test/logo.png'),
  ])
    expect(dispatch(request)).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});

it('entrega la respuesta del servidor o una página local sin caché al perder la conexión', async () => {
  const response = new Response('Servidor disponible');
  const request = navigation('/login');
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(response)
    .mockRejectedValueOnce(new TypeError('Synthetic network failure'));
  vi.stubGlobal('fetch', fetcher);
  await expect(dispatch(request).mock.calls[0]?.[0]).resolves.toBe(response);
  const offline = await dispatch(request).mock.calls[0]?.[0];
  expect(fetcher.mock.calls).toEqual([[request], [request]]);
  expect(offline?.status).toBe(503);
  expect(offline?.headers.get('Cache-Control')).toBe('no-store');
  expect(offline?.headers.get('Content-Type')).toContain('text/html');
  expect(await offline?.text()).toContain('Reintentar conexión');
});
