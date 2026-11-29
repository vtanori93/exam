import type {
  Customer,
  CustomerReader,
  CustomerWriter,
} from '../domain/customer';
import { isStatus } from '../domain/customer';
import {
  isRecord,
  readBusiness,
  readResponse,
  RequestProblem,
} from '#lib/shared/problem.ts';
import { request } from '#lib/shared/transport.ts';

function isCustomer(value: unknown): value is Customer {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.email === 'string' &&
    typeof value.status === 'string' &&
    isStatus(value.status) &&
    typeof value.created_at === 'string' &&
    Number.isFinite(Date.parse(value.created_at))
  );
}

function isList(value: unknown): value is Customer[] {
  return Array.isArray(value) && value.every(isCustomer);
}

export function customerApi(
  fetcher: typeof fetch,
  origin?: string,
  signal?: AbortSignal,
): CustomerReader & CustomerWriter {
  const base = '/api/customers';
  async function write(path: string, method: string, body: object) {
    return readResponse<Customer>(
      await request(fetcher, path, {
        method,
        body: JSON.stringify(body),
        headers: {
          'Content-Type': 'application/json',
          ...(origin ? { Origin: origin } : {}),
        },
      }),
      isCustomer,
    );
  }
  return {
    async list(filters) {
      const params = new URLSearchParams({
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.search ? { search: filters.search } : {}),
        ...(filters.page > 1 ? { page: String(filters.page) } : {}),
        ...(filters.pageSize !== 25
          ? { page_size: String(filters.pageSize) }
          : {}),
      });
      const response = await request(
        fetcher,
        params.size ? `${base}?${params}` : base,
        signal ? { signal } : undefined,
      );
      const { data: items, pagination } = await readBusiness(response, isList);
      const total = pagination?.total_items;
      const pages =
        typeof total === 'number' ? Math.ceil(total / filters.pageSize) : -1;
      if (
        !pagination ||
        typeof total !== 'number' ||
        !Number.isSafeInteger(total) ||
        total < items.length ||
        items.length > filters.pageSize ||
        pagination.page !== filters.page ||
        pagination.page_size !== filters.pageSize ||
        pagination.total_pages !== pages ||
        pagination.has_next !== filters.page < pages ||
        pagination.has_previous !== (filters.page > 1 && pages > 0)
      ) {
        throw new RequestProblem(502, {
          message: 'El listado no incluye metadatos válidos.',
          errors: [],
        });
      }
      return { items, total };
    },
    async get(id) {
      return readResponse<Customer>(
        await request(
          fetcher,
          `${base}/${encodeURIComponent(id)}`,
          signal ? { signal } : undefined,
        ),
        isCustomer,
      );
    },
    create(customer) {
      return write(base, 'POST', customer);
    },
    updateStatus(id, status) {
      return write(`${base}/${encodeURIComponent(id)}/status`, 'PATCH', {
        status,
      });
    },
  };
}
