import type { Cookies } from '@sveltejs/kit';

const name = 'customer_created';
const path = '/';

export function setCreatedNotice(cookies: Cookies): void {
  cookies.set(name, '1', { path, maxAge: 60 });
}

export function consumeCreatedNotice(cookies: Cookies): boolean {
  const created = cookies.get(name) === '1';
  if (created) cookies.delete(name, { path });
  return created;
}
