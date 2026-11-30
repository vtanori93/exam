import { render } from 'svelte/server';
import { expect, it } from 'vitest';
import StatusControls from './fixtures/StatusControls.svelte';

it('anuncia actividad y deshabilita el envío mientras está pendiente', () => {
  const { body } = render(StatusControls, { props: { pending: true } });
  expect(body).toMatch(/<button[^>]*disabled/);
  expect(body).toContain('aria-busy="true"');
  expect(body).toContain('role="progressbar"');
  expect(body).toContain('role="status"');
  expect(body).toContain('Processing');
  expect(body).not.toContain('role="alert"');
});

it('anuncia mensajes de error y éxito con el rol que corresponde', () => {
  const failure = render(StatusControls, {
    props: { pending: false, message: 'Mensaje de prueba' },
  }).body;
  expect(failure).toContain('role="alertdialog"');
  expect(failure).not.toContain('aria-busy="true"');
  expect(failure).not.toContain('role="progressbar"');
  expect(failure).toContain('Mensaje de prueba');

  const success = render(StatusControls, {
    props: { pending: false, success: true, message: 'Guardado' },
  }).body;
  expect(success).toContain('role="dialog"');
  expect(success).toContain('Guardado');
  expect(success).not.toContain('role="alert"');
});
