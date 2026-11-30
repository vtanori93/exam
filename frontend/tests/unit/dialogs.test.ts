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

it('rechaza solicitudes nuevas después de cerrar y resuelve la cola y el diálogo activo', async () => {
  const controller = createDialogs();
  const request = {
    kind: 'error',
    key: 'first',
    title: 'Error',
    message: 'Falla',
  } as const;
  controller.finish('accepted');
  const first = controller.open(request);
  const waiting = controller.open({ ...request, key: 'waiting' });
  controller.dispose();
  expect(await Promise.all([first, waiting, controller.open(request)])).toEqual(
    ['dismissed', 'dismissed', 'dismissed'],
  );
});

it.each([
  [
    'customer-list',
    404,
    true,
    'No se encontró la ruta del directorio.',
    undefined,
  ],
  ['customer-list', 418, true, 'No se pudo aceptar la solicitud.', undefined],
  ['customer-list', 503, true, 'Folio: synthetic-id.', 'Volver a intentar'],
  [
    'customer-list',
    undefined,
    true,
    'No se pudo consultar el servicio.',
    'Volver a intentar',
  ],
  [
    'customer-detail',
    503,
    false,
    'Volver al portal te permite continuar',
    'Volver al portal',
  ],
] as const)(
  'selecciona el mensaje y la recuperación para %s (%s)',
  (operation, status, retry, message, recovery) => {
    const failure =
      status === undefined
        ? new Error('fallo privado')
        : new RequestProblem(status, {
            message: 'fallo privado',
            errors: [],
            requestId: 'synthetic-id',
          });
    const popup = errorDialog(operation, failure, retry);
    expect(popup.message).toContain(message);
    expect(popup.message).not.toContain('fallo privado');
    expect(popup).toMatchObject(recovery ? { recovery } : { kind: 'error' });
    if (!recovery) expect(popup).not.toHaveProperty('recovery');
  },
);

it('deduplica la sesión vencida entre operaciones y conserva el título de página', () => {
  const session = new RequestProblem(401, { message: '', errors: [] });
  expect(errorDialog('page', session)).toMatchObject({
    key: 'session-expired',
    title: 'No pudimos abrir esta página',
  });
  expect(errorDialog('customer-list', session)).toMatchObject({
    key: 'session-expired',
  });
  expect(errorDialog('login', session)).toMatchObject({ key: 'login:401' });
});
