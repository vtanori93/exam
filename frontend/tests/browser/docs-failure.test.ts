import { flushSync, mount, unmount } from 'svelte';
import { page } from 'vitest/browser';
import { expect, it, vi } from 'vitest';
import RouteView from '../unit/fixtures/RouteView.svelte';

vi.mock('$app/navigation', () => ({
  afterNavigate: vi.fn(),
  beforeNavigate: vi.fn(),
  goto: vi.fn(),
}));
vi.mock('swagger-ui-dist/swagger-ui-bundle.js', () => {
  throw new Error('Synthetic bundle loading failure');
});

it('muestra un error seguro de Swagger solo mientras la vista sigue montada', async () => {
  const mountDocs = () =>
    mount(RouteView, {
      target: document.body,
      props: { view: { name: 'docs' } },
    });
  const removed = mountDocs();
  flushSync();
  await unmount(removed);
  await vi.dynamicImportSettled();
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();

  const active = mountDocs();
  try {
    const dialog = page.getByRole('alertdialog');
    await expect
      .element(dialog.getByText('No se pudo cargar Swagger.', { exact: true }))
      .toBeVisible();
    expect(dialog.element().textContent).not.toContain('Synthetic bundle');
    await dialog.getByRole('button', { name: 'Cerrar' }).click();
    await expect.element(dialog).not.toBeInTheDocument();
  } finally {
    await unmount(active);
  }
});
