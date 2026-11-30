import { expect, it, vi } from 'vitest';
import { request } from '../../src/lib/shared/transport';

it('reintenta una lectura transitoria una sola vez', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  const response = await request(fetcher, '/api/customers');
  expect(response.ok).toBe(true);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('preserva Retry-After y evita reenviar mutaciones', async () => {
  const response = new Response(null, {
    status: 503,
    headers: { 'Retry-After': '8' },
  });
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response);
  await expect(request(fetcher, '/api/customers')).resolves.toBe(response);
  fetcher.mockRejectedValueOnce(new TypeError('detalle privado'));
  await expect(
    request(fetcher, '/api/customers', { method: 'POST' }),
  ).rejects.toMatchObject({
    status: 503,
    problem: { code: 'unavailable', errors: [] },
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('distingue los plazos vencidos de la cancelación del usuario', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockRejectedValue(new DOMException('test', 'TimeoutError'));
  await expect(request(fetcher, '/api/customers')).rejects.toMatchObject({
    status: 504,
  });
  expect(fetcher).toHaveBeenCalledTimes(2);

  const controller = new AbortController();
  fetcher.mockImplementationOnce(() => {
    controller.abort();
    return Promise.reject(new DOMException('test', 'AbortError'));
  });
  await expect(
    request(fetcher, '/api/customers', { signal: controller.signal }),
  ).rejects.toBe(controller.signal.reason);
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it('cancela la espera de reintento sin iniciar otra lectura', async () => {
  vi.useFakeTimers();
  try {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 502 }));
    const controller = new AbortController();
    const failure = new DOMException('Synthetic cancel', 'AbortError');
    const pending = request(fetcher, '/api/customers', {
      signal: controller.signal,
    });
    const cancelled = expect(pending).rejects.toBe(failure);
    await vi.advanceTimersByTimeAsync(30);
    controller.abort(failure);
    await cancelled;
    await vi.runAllTimersAsync();
    expect(fetcher).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

it('normaliza una cancelación con motivo no estructurado y tolera un cuerpo bloqueado', async () => {
  vi.useFakeTimers();
  try {
    const response = new Response('Temporal', { status: 503 });
    const reader = response.body?.getReader();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
    const controller = new AbortController();
    const outcome = expect(
      request(fetcher, '/api/customers', { signal: controller.signal }),
    ).rejects.toMatchObject({
      name: 'AbortError',
      message: 'Solicitud cancelada.',
    });
    await vi.advanceTimersByTimeAsync(30);
    controller.abort('filter changed');
    await outcome;
    expect(fetcher).toHaveBeenCalledOnce();
    reader?.releaseLock();
  } finally {
    vi.useRealTimers();
  }
});
