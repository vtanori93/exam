import { expect, it } from 'vitest';
import { pageWindow } from '../../src/lib/shared/presentation/page-window';

it('muestra todas las páginas cuando caben y queda vacío si no hay resultados', () => {
  expect(pageWindow(1, 0)).toEqual([]);
  expect(pageWindow(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
});

it('conserva los extremos y el ancho de la ventana al cambiar de página', () => {
  expect(pageWindow(1, 15)).toEqual([1, 2, 3, 4, 5, 'end-gap', 15]);
  expect(pageWindow(8, 15)).toEqual([1, 'start-gap', 7, 8, 9, 'end-gap', 15]);
  expect(pageWindow(15, 15)).toEqual([1, 'start-gap', 11, 12, 13, 14, 15]);
});

it('mantiene disponibles las últimas páginas si la actual quedó fuera del rango', () => {
  expect(pageWindow(20, 15)).toEqual([1, 'start-gap', 11, 12, 13, 14, 15]);
});
