import { expect, it } from 'vitest';
import { createDialogs } from '../../src/lib/shared/dialog/controller';
import { errorDialog } from '../../src/lib/shared/dialog/errors';
import { RequestProblem } from '../../src/lib/shared/problem';

it('deduplica errores, ordena la cola y resuelve al desmontarse', async () => {
  const controller = createDialogs();
  const order: string[] = [];
  const unsubscribe = controller.subscribe((item) => {
    if (item) order.push(item.key);
  });
  const question = {
    kind: 'question',
    key: 'first',
    title: 'Salir',
    message: 'Hay cambios',
    accept: 'Salir',
    cancel: 'Seguir',
  } as const;
  const first = controller.open(question);
  expect(await controller.open(question)).toBe('dismissed');
  const waiting = controller.open({ ...question, key: 'second' });
  const failure = {
    kind: 'error',
    key: 'failure',
    title: 'Error',
    message: 'Falla',
  } as const;
  const error = controller.open(failure);
  expect(controller.open(failure)).toBe(error);
  controller.finish('accepted');
  expect(await first).toBe('accepted');
  controller.finish('dismissed');
  expect(await error).toBe('dismissed');
  controller.dispose();
  expect(await waiting).toBe('dismissed');
  expect(order).toEqual(['first', 'failure', 'second']);
  unsubscribe();
});

it('usa mensajes seguros para fallas del API', () => {
  const popup = errorDialog(
    'change-status',
    new RequestProblem(403, {
      message: 'Detalle técnico privado',
      errors: [],
    }),
  );
  expect(popup.message).toContain('permiso');
  expect(popup.message).not.toContain('privado');
});
