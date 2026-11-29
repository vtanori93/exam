import type { RequestHandler } from './$types';
import { forward } from '#lib/server/bff.ts';

export const GET: RequestHandler = (event) => {
  const params = new URLSearchParams();
  for (const key of ['status', 'search', 'page', 'page_size']) {
    const value = event.url.searchParams.get(key);
    if (value !== null) params.set(key, value);
  }
  const query = params.size ? `?${params}` : '';
  return forward(event, `/customers${query}`, { protected: true });
};

export const POST: RequestHandler = (event) =>
  forward(event, '/customers', {
    protected: true,
    contentType: 'application/json',
  });
