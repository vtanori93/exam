import { expect, it, vi } from 'vitest';
import { customerApi } from '../../src/lib/modules/customers/infrastructure/http';

const abortSignal: unknown = expect.any(AbortSignal);

const customer = {
  id: 'one',
  name: 'Cliente',
  email: 'cliente@example.com',
  status: 'ACTIVE',
  created_at: '2026-01-01T00:00:00Z',
};
const filters = {
  status: undefined,
  search: '',
  page: 1,
  pageSize: 25,
} as const;
const pagination = {
  page: 1,
  page_size: 25,
  total_items: 1,
  total_pages: 1,
  has_next: false,
  has_previous: false,
};

function business(data: unknown, page: typeof pagination | null = null) {
  return Response.json({
    success: true,
    data,
    error: null,
    meta: {
      request_id: '0123456789abcdef0123456789abcdef',
      trace_id: null,
      timestamp: customer.created_at,
      pagination: page,
    },
  });
}

it('conserva filtros, paginación y la señal de cancelación', async () => {
  const signal = new AbortController().signal;
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(
    business([], {
      ...pagination,
      page: 3,
      page_size: 50,
      has_previous: true,
    }),
  );
  const api = customerApi(fetcher, undefined, signal);
  await expect(
    api.list({ status: 'ACTIVE', search: 'Ana y Luis', page: 3, pageSize: 50 }),
  ).resolves.toEqual({ items: [], total: 1 });
  expect(fetcher).toHaveBeenCalledWith(
    '/api/customers?status=ACTIVE&search=Ana+y+Luis&page=3&page_size=50',
    { signal: abortSignal },
  );
});

it('solicita la primera página predeterminada sin parámetros', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValue(business([customer], pagination));
  await expect(customerApi(fetcher).list(filters)).resolves.toEqual({
    items: [customer],
    total: 1,
  });
  expect(fetcher).toHaveBeenCalledWith('/api/customers', {
    signal: abortSignal,
  });
});

it.each([
  null,
  { ...pagination, total_items: 0 },
  { ...pagination, total_items: 1.5 },
  { ...pagination, page: 2 },
  { ...pagination, page_size: 50 },
  { ...pagination, total_pages: 2 },
  { ...pagination, has_next: true },
  { ...pagination, has_previous: true },
])('rechaza metadatos de página incoherentes (%j)', async (page) => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValue(business([customer], page));
  await expect(customerApi(fetcher).list(filters)).rejects.toMatchObject({
    status: 502,
  });
});

it.each([
  null,
  { ...customer, id: null },
  { ...customer, name: 3 },
  { ...customer, email: undefined },
  { ...customer, status: null },
  { ...customer, status: 'DELETED' },
  { ...customer, created_at: 0 },
  { ...customer, created_at: 'fecha inválida' },
])('rechaza clientes que incumplen el contrato (%j)', async (data) => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(business(data));
  await expect(customerApi(fetcher).get('one')).rejects.toMatchObject({
    status: 502,
  });
});

it('codifica el identificador y envía origen y JSON al escribir', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockImplementation(() => Promise.resolve(business(customer)));
  const api = customerApi(fetcher, 'https://portal.example.com');
  const fields = { name: customer.name, email: customer.email };

  await expect(api.get('id/1')).resolves.toEqual(customer);
  await expect(api.create(fields)).resolves.toEqual(customer);
  await expect(api.updateStatus('id/1', 'ACTIVE')).resolves.toEqual(customer);

  const headers = {
    'Content-Type': 'application/json',
    Origin: 'https://portal.example.com',
  };
  expect(fetcher).toHaveBeenNthCalledWith(1, '/api/customers/id%2F1', {
    signal: abortSignal,
  });
  expect(fetcher).toHaveBeenNthCalledWith(2, '/api/customers', {
    method: 'POST',
    body: JSON.stringify(fields),
    headers,
    signal: abortSignal,
  });
  expect(fetcher).toHaveBeenNthCalledWith(3, '/api/customers/id%2F1/status', {
    method: 'PATCH',
    body: JSON.stringify({ status: 'ACTIVE' }),
    headers,
    signal: abortSignal,
  });
});

it('propaga la cancelación de una lectura individual y omite origen cuando no se indicó', async () => {
  const controller = new AbortController();
  const fetcher = vi
    .fn<typeof fetch>()
    .mockImplementation(() => Promise.resolve(business(customer)));
  const api = customerApi(fetcher, undefined, controller.signal);
  await expect(api.get('one')).resolves.toEqual(customer);
  const signal = fetcher.mock.calls[0]?.[1]?.signal;
  controller.abort();
  expect(signal?.aborted).toBe(true);
  await expect(
    api.create({ name: customer.name, email: customer.email }),
  ).resolves.toEqual(customer);
  expect(new Headers(fetcher.mock.calls[1]?.[1]?.headers).has('Origin')).toBe(
    false,
  );
});
