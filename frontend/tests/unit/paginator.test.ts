import { render } from 'svelte/server';
import { expect, it } from 'vitest';
import PagerExample from './fixtures/PagerExample.svelte';

it('anuncia el rango real y marca la página actual y los saltos', () => {
  const { body } = render(PagerExample, {
    props: { page: 10, count: 25, total: 400 },
  });
  expect(body).toContain('Mostrando 226–250 de 400 clientes');
  expect(body).toContain('aria-current="page" aria-label="Página 10"');
  expect(body).toContain('aria-label="Página 1"');
  expect(body).toContain('aria-label="Página 16"');
  expect(body.match(/>…</g)).toHaveLength(2);
});

it('conserva los botones de recuperación cuando la página queda fuera de rango', () => {
  const { body } = render(PagerExample, {
    props: { page: 4, total: 26, count: 0, locale: 'en-MX' },
  });
  expect(body).toContain('Showing 0 of 26 customers');
  expect(body).toMatch(/title="Previous">/);
  expect(body).toMatch(/title="Next" disabled/);
  expect(body).toMatch(/title="Last page">/);
  expect(body).not.toContain('aria-current="page"');
});

it('bloquea el selector y la navegación durante una consulta', () => {
  const { body } = render(PagerExample, {
    props: { page: 1, total: 1, count: 1, loading: true },
  });
  expect(body).toContain('Mostrando 1 de 1 cliente');
  expect(body).toContain('aria-busy="true"');
  expect(body).toMatch(/<select[^>]*disabled/);
  expect(body).toMatch(
    /title="First page" disabled|title="Primera página" disabled/,
  );
});
