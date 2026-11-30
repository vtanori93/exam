import { render } from 'svelte/server';
import { expect, it, vi } from 'vitest';
import SelectField from '../../src/lib/shared/presentation/SelectField.svelte';
import Controls from '../browser/fixtures/Controls.svelte';

it('identifica el selector nativo y muestra una opción inicial cuando falta el valor', () => {
  const { body } = render(SelectField, {
    props: {
      label: 'Categoría',
      options: [{ text: 'A', value: 'a' }],
      onSelect: vi.fn(),
      value: '',
    },
  });
  expect(body).toMatch(/<select id="[^"]+-native"/);
  expect(body).toMatch(
    /<option value="" selected="" disabled=""[^>]*>Categoría<\/option>/,
  );
  expect(body).toMatch(/<option value="a"[^>]*>A<\/option>/);
});

it('asocia la acción de recuperación a un diálogo inicial con título accesible', () => {
  const { body } = render(Controls, {
    props: {
      select: vi.fn(),
      options: [],
      initialDialog: {
        kind: 'error',
        key: 'initial',
        title: 'Consulta no disponible',
        message: 'Vuelve a intentar.',
        recovery: 'Reintentar',
      },
    },
  });
  expect(body).toContain('role="alertdialog"');
  expect(body).toContain('Consulta no disponible');
  expect(body).toMatch(/<button[^>]*>.*Reintentar.*<\/button>/);
});
