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

it('renderiza un solo diálogo de error y conserva el usuario al regresar del formulario', () => {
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
  expect(body).not.toContain('Tu sesión terminó.');
  expect(body).toContain('Credenciales inválidas.');
  expect(body).toContain('value="test@example.com"');
  expect(body).toMatch(/type="password"/);
  expect(body).toContain('href="/docs"');
});

it('renderiza el aviso de sesión vencida como diálogo en la respuesta HTML', () => {
  const { body } = render(RouteView, {
    props: {
      view: {
        name: 'login',
        props: {
          params: {},
          data: { sessionExpired: true, locale: 'es-MX' },
          form: null,
        },
      },
    },
  });
  expect(body).toContain('Tu sesión terminó.');
  expect(body).toMatch(/<dialog open[^>]*data-kind="info"/);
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
    message: 'No hay clientes para mostrar.',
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
            form: null,
          },
        },
      },
    });
    expect(body).toContain(message);
    expect(body).toContain('aria-current="page"');
    expect(body).toContain('href="/customers/new"');
    expect(body).not.toContain('name="email"');
    expect(body).toContain('href="/profile"');
    expect(body).not.toContain('action="/logout"');
  },
);

it('muestra datos públicos y un enlace de edición en el detalle del cliente', () => {
  const { body } = render(RouteView, {
    props: {
      view: {
        name: 'detail',
        props: {
          params: { customer_id: customer.id },
          data: { ...user, customer },
        },
      },
    },
  });
  expect(body).toContain('ana@example.com');
  expect(body).toContain(`datetime="${customer.created_at}"`);
  expect(body).toContain(`href="/customers/${customer.id}/edit"`);
  expect(body).not.toContain('name="confirmed"');
});

it('mantiene alta y edición en páginas separadas con respaldo HTML', () => {
  const { body: create } = render(RouteView, {
    props: {
      view: {
        name: 'create',
        props: {
          params: {},
          data: user,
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
  expect(create).toContain('name="email"');
  expect(create).toContain('Este correo ya está registrado.');
  expect(create).not.toContain('name="status"');

  const { body } = render(RouteView, {
    props: {
      view: {
        name: 'edit',
        props: {
          params: { customer_id: customer.id },
          data: { ...user, customer },
          form: { success: true, message: 'Estado actualizado.' },
        },
      },
    },
  });
  expect(body).toMatch(/value="PENDING"[^>]*checked/);
  expect(body).toContain('name="confirmed"');
  expect(body).toContain('Estado actualizado.');
  expect(body).not.toContain('name="email"');
});

it('renderiza el aviso de alta y el cambio de estado dentro del listado', () => {
  const { body } = render(RouteView, {
    props: {
      view: {
        name: 'customers',
        props: {
          params: {},
          form: null,
          data: {
            ...user,
            created: true,
            customers: {
              value: { items: [customer], total: 1 },
              status: 0,
              retryUntil: undefined,
            },
          },
        },
      },
    },
  });
  expect(body).toContain('Cliente registrado.');
  expect(body).toContain('Cambiar estado');
  expect(body).toContain(`action="/customers/${customer.id}/edit"`);
  expect(body).toMatch(/<option[^>]*value="PENDING"[^>]*selected/);
});

it('renderiza la cuenta y el cierre de sesión en el perfil protegido', () => {
  const { body, head } = render(RouteView, {
    props: { view: { name: 'profile', props: { data: user, params: {} } } },
  });
  expect(head).toContain('Perfil | Nexo Clientes');
  expect(body).toContain(user.identity.username);
  expect(body).toMatch(/method="POST" action="\/logout"/);
  expect(body).toContain('Idioma');
});
