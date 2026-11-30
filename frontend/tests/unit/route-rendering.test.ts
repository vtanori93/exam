import { render } from 'svelte/server';
import { expect, it, vi } from 'vitest';
import RouteView from './fixtures/RouteView.svelte';

const state = vi.hoisted(() => ({
  route: { id: '/(protected)' },
  status: 404,
  error: { message: 'Internal diagnostic', requestId: 'synthetic-request' },
}));
vi.mock('$app/state', () => ({ page: state }));

const customer = {
  id: 'a3a3a3a3-0000-4000-8000-000000000000',
  name: 'Ana & Sam',
  email: 'ana@example.com',
  status: 'PENDING',
  created_at: '2026-01-20T00:00:00Z',
} as const;
const user = {
  identity: { id: 'synthetic-id', username: 'test@example.com' },
  sessionRemainingMs: undefined,
  locale: 'es-MX',
} as const;

it('presenta motivo de sesión vencida y conserva únicamente el usuario al regresar del formulario', () => {
  const { body, head } = render(RouteView, {
    props: {
      view: {
        name: 'login',
        props: {
          params: {},
          data: { sessionExpired: true, locale: 'es-MX' },
          form: {
            username: 'test@example.com',
            message: 'Credenciales inválidas.',
          },
        },
      },
    },
  });
  expect(head).toContain('Iniciar sesión | Nexo Clientes');
  expect(body).toContain('Tu sesión terminó.');
  expect(body).toContain('Credenciales inválidas.');
  expect(body).toContain('value="test@example.com"');
  expect(body).toMatch(/type="password"/);
  expect(body).toContain('href="/docs"');
});

it('renderiza documentación en inglés dentro del layout compartido', () => {
  const { body } = render(RouteView, {
    props: { locale: 'en-MX', view: { name: 'docs' } },
  });
  expect(body).toContain('API documentation');
  expect(body).toContain('docs-host');
  expect(body).toContain('Back to the dashboard');
});

it('ofrece regreso al portal en un error de página con JavaScript deshabilitado', () => {
  const { body } = render(RouteView, {
    props: { view: { name: 'error' } },
  });
  expect(body).toContain('<noscript>');
  expect(body).toContain('Página no disponible');
  expect(body).toContain('Volver al portal');
  expect(body).not.toContain('Internal diagnostic');
});

it.each([
  { status: 0, items: [customer], total: 1, message: 'Ana &amp; Sam' },
  {
    status: 0,
    items: [],
    total: 0,
    message: 'Aún no hay clientes registrados.',
  },
  {
    status: 0,
    items: [],
    total: 37,
    message: 'Esta página ya no está disponible.',
  },
  { status: 503, items: [], total: 0, message: 'Reintentar consulta' },
])(
  'renderiza el directorio según el resultado de servidor: $message',
  ({ status, items, total, message }) => {
    const { body } = render(RouteView, {
      props: {
        view: {
          name: 'customers',
          props: {
            params: {},
            data: {
              ...user,
              customers: {
                status,
                value: { items, total },
                retryUntil: undefined,
              },
            },
            form: {
              name: 'Ana & Sam',
              email: 'ana@example.com',
              success: false,
              message: 'Revisa los datos.',
              errors: [
                { field: 'email', message: 'Este correo ya está registrado.' },
              ],
            },
          },
        },
      },
    });
    expect(body).toContain(message);
    expect(body).toContain('aria-current="page"');
    expect(body).toContain('Este correo ya está registrado.');
    expect(body).toMatch(/method="POST" action="\/logout"/);
  },
);

it('muestra los datos públicos y la confirmación de cambio de estado sin JavaScript', () => {
  const { body } = render(RouteView, {
    props: {
      view: {
        name: 'detail',
        props: {
          params: { customer_id: customer.id },
          data: { ...user, customer },
          form: { success: true, message: 'Estado actualizado.' },
        },
      },
    },
  });
  expect(body).toContain('ana@example.com');
  expect(body).toContain(`datetime="${customer.created_at}"`);
  expect(body).toMatch(/value="PENDING"[^>]*checked/);
  expect(body).toContain('name="confirmed"');
  expect(body).toContain('Estado actualizado.');
});

it('presenta el catálogo en el layout protegido', () => {
  state.route.id = '/(protected)/components';
  try {
    const { body } = render(RouteView, {
      props: { view: { name: 'catalog' } },
    });
    expect(body).toContain('Catálogo de componentes');
    expect(body).toContain('aria-current="page"');
    expect(body).toContain('test@example.com');
  } finally {
    state.route.id = '/(protected)';
  }
});
