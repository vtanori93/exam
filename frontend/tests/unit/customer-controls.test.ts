import { render } from 'svelte/server';
import { expect, it, vi } from 'vitest';
import type { Customer } from '../../src/lib/modules/customers/domain/customer';
import CustomerControls from './fixtures/CustomerControls.svelte';

vi.mock('$app/paths', () => ({
  resolve: (_path: string, params: { customer_id: string }) =>
    '/customers/' + params.customer_id,
}));

const customer: Customer = {
  id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  name: 'Ana <b>Prueba</b>',
  email: 'ana@example.test',
  status: 'BLOCKED',
  created_at: '2026-01-01T00:00:00Z',
};

it('conserva el título, el enlace accesible y la fecha de registro al renderizar el directorio', () => {
  const { body } = render(CustomerControls, {
    props: {
      customers: [
        customer,
        { ...customer, id: 'another-id', status: 'ACTIVE', name: 'María' },
      ],
    },
  });
  expect(body).toContain('<h1>Clientes</h1>');
  expect(body).toContain('Consulta los resultados.');
  expect(body).toContain('href="#directory"');
  expect(body).toContain('Listado de clientes');
  expect(body).toContain('href="/customers/' + customer.id + '"');
  expect(body).toContain('aria-label="Ver detalle de Ana &lt;b>Prueba&lt;/b>"');
  expect(body).toContain('datetime="' + customer.created_at + '"');
  expect(body).toMatch(/class="badge [^"]*\bblocked">Bloqueado/);
  expect(body).toMatch(/class="badge [^"]*\bactive">Activo/);
  expect(body).not.toContain('<b>Prueba');
});

it('asocia el error con el campo y conserva la contraseña oculta en el HTML inicial', () => {
  const { body } = render(CustomerControls, {
    props: { customers: [], problem: 'Ingresa un correo válido.' },
  });
  expect(body).toContain('aria-describedby="email-problem"');
  expect(body).toContain('aria-invalid="true"');
  expect(body).toContain('id="email-problem"');
  expect(body).toMatch(/id="password"[^>]*type="password"/);
  expect(body).toMatch(
    /<button[^>]*hidden[^>]*aria-label="Mostrar contraseña"/,
  );
  expect(body).toMatch(/type="radio"[^>]*value="BLOCKED"[^>]*checked/);
  expect(body).toMatch(/<svg[^>]*aria-hidden="true"/);
});
