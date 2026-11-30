import { mount, unmount } from 'svelte';
import { page, userEvent } from 'vitest/browser';
import { afterEach, expect, it, vi } from 'vitest';
import Controls from './fixtures/Controls.svelte';
import SelectField from '../../src/lib/shared/presentation/SelectField.svelte';
import PagerExample from '../unit/fixtures/PagerExample.svelte';

let view: ReturnType<typeof Controls> | undefined;
afterEach(async () => {
  if (view) await unmount(view);
  view = undefined;
  vi.restoreAllMocks();
});

it('mantiene deshabilitada la navegación del paginador cuando recibe un total vacío', async () => {
  view = mount(PagerExample, {
    target: document.body,
    props: { page: 1, total: 0, count: 0 },
  });
  await expect
    .element(page.getByRole('button', { name: 'Anterior' }))
    .toBeDisabled();
  await expect
    .element(page.getByRole('button', { name: 'Siguiente' }))
    .toBeDisabled();
  expect(page.getByText('Página 1 de 0').elements()).toHaveLength(0);
});

it('preserva la selección nativa al montar y ajusta la lista al espacio disponible', async () => {
  const select = vi.fn<(value: string) => void>();
  vi.spyOn(window, 'visualViewport', 'get').mockReturnValue(null);
  view = mount(Controls, {
    target: document.body,
    props: {
      select,
      options: Array.from({ length: 20 }, (_item, index) => ({
        text: 'Categoría ' + String(index + 1),
        value: String(index + 1),
      })),
    },
  });
  const native = document.querySelector('select');
  expect(native?.selectedOptions[0]?.textContent).toBe('Elige categoría');
  if (!native) throw new Error('Falta el selector nativo.');
  native.value = '2';
  native.dispatchEvent(new Event('change', { bubbles: true }));
  expect(select).toHaveBeenCalledWith('2');
  const control = page.getByRole('combobox', { name: 'Categoría' });
  await expect.element(control).toHaveAttribute('role', 'combobox');
  const button = control.element();
  if (!(button instanceof HTMLButtonElement))
    throw new Error('Falta el control mejorado.');
  button.focus();
  vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, innerHeight - 55, 200, 44),
  );
  button.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
  );
  const list = page.getByRole('listbox', { name: 'Categoría' });
  await expect.element(list).toHaveClass('above');
  await userEvent.keyboard('{End}');
  await vi.waitFor(() => expect(list.element().scrollTop).toBeGreaterThan(0));
  const previousOffset = list.element().scrollTop;
  await userEvent.keyboard('{Home}');
  await vi.waitFor(() =>
    expect(list.element().scrollTop).toBeLessThan(previousOffset),
  );
  await userEvent.keyboard('{ArrowUp}{Enter}');
  expect(select).toHaveBeenLastCalledWith('20');
  await control.click();
  await userEvent.keyboard('{ArrowDown}{Escape}');
  await expect.element(control).toHaveAttribute('aria-expanded', 'false');
  await control.click();
  await control.click();
  await expect.element(control).toHaveAttribute('aria-expanded', 'false');
  await userEvent.keyboard('{Escape}x');
  await userEvent.keyboard('{ArrowDown}{Tab}');
  await expect.element(control).toHaveAttribute('aria-expanded', 'false');
});

it('evita seleccionar valores inexistentes y cierra al deshabilitar el control', async () => {
  const select = vi.fn<(value: string) => void>();
  view = mount(Controls, {
    target: document.body,
    props: { select, options: [] },
  });
  const control = page.getByRole('combobox', { name: 'Categoría' });
  await control.click();
  await userEvent.keyboard('{Enter}');
  expect(select).not.toHaveBeenCalled();
  await page.getByRole('button', { name: 'Alternar selector' }).click();
  await expect.element(control).toBeDisabled();
  await expect.element(control).toHaveAttribute('aria-expanded', 'false');
});

it('consume una sola cola de diálogos y mantiene el foco del elemento que la abrió', async () => {
  view = mount(Controls, {
    target: document.body,
    props: { select: vi.fn(), options: [{ value: '', text: 'Todas' }] },
  });
  const trigger = page.getByRole('button', { name: 'Pregunta de prueba' });
  await trigger.click();
  const question = page.getByRole('dialog', { name: '¿Descartar cambios?' });
  await expect
    .element(question.getByRole('button', { name: 'Conservar' }))
    .toHaveFocus();
  await userEvent.keyboard('{Escape}');
  const confirmation = page.getByRole('dialog', {
    name: '¿Eliminar registro?',
  });
  const action = confirmation.getByRole('button', { name: 'Eliminar' });
  await expect.element(action).toHaveClass('destructive');
  await action.click();
  await expect.element(trigger).toHaveFocus();
});

it('muestra un diálogo de recuperación con enlace cuando llega una respuesta HTML', async () => {
  view = mount(Controls, {
    target: document.body,
    props: {
      select: vi.fn(),
      options: [],
      staticDialog: true,
      initialDialog: {
        kind: 'error',
        key: 'recovery',
        title: 'Página no disponible',
        message: 'Vuelve al portal.',
        recovery: 'Volver al portal',
      },
    },
  });
  const notice = page.getByRole('alertdialog', {
    name: 'Página no disponible',
  });
  await expect
    .element(notice.getByRole('link', { name: 'Volver al portal' }))
    .toHaveAttribute('href', '/');
});

it('reconoce un origen de foco SVG al abrir el diálogo con el teclado', async () => {
  view = mount(Controls, {
    target: document.body,
    props: { select: vi.fn(), options: [{ value: '', text: 'Todas' }] },
  });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('tabindex', '0');
  document.body.append(svg);
  try {
    svg.focus();
    expect(document.activeElement).toBe(svg);
    const trigger = page
      .getByRole('button', { name: 'Pregunta de prueba' })
      .element();
    trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await expect
      .element(page.getByRole('dialog', { name: '¿Descartar cambios?' }))
      .toBeVisible();
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('{Escape}');
  } finally {
    svg.remove();
  }
});

it('usa la etiqueta como texto inicial cuando el selector no recibe un marcador', async () => {
  const select = vi.fn<(value: string) => void>();
  view = mount(SelectField, {
    target: document.body,
    props: {
      label: 'Categoría',
      value: '',
      options: [{ value: 'a', text: 'A' }],
      onSelect: select,
    },
  });
  const combo = page.getByRole('combobox', { name: 'Categoría' });
  await expect
    .element(combo.getByText('Categoría', { exact: true }))
    .toBeVisible();
  const native = document.querySelector('select');
  expect(native?.selectedOptions[0]?.textContent).toBe('Categoría');
  await combo.click();
  await page.getByRole('option', { name: 'A' }).click();
  expect(select).toHaveBeenCalledWith('a');
});
