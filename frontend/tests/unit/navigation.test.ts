import { beforeNavigate, goto, type BeforeNavigate } from '$app/navigation';
import { match } from '$app/paths';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  createDialogs,
  useDialogs,
} from '../../src/lib/shared/dialog/controller';
import { guardChanges } from '../../src/lib/shared/dialog/navigation';

vi.mock('$app/navigation', () => ({ beforeNavigate: vi.fn(), goto: vi.fn() }));
vi.mock(import('$app/paths'), async (original) => ({
  ...(await original()),
  match: vi.fn(),
}));
vi.mock(
  import('../../src/lib/shared/dialog/controller.ts'),
  async (original) => ({
    ...(await original()),
    useDialogs: vi.fn(),
  }),
);

let dialogs: ReturnType<typeof createDialogs>;

beforeEach(() => {
  dialogs = createDialogs();
  vi.mocked(useDialogs).mockReturnValue(dialogs);
});

afterEach(() => {
  dialogs.dispose();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

function navigate(
  to: BeforeNavigate['to'],
  willUnload = false,
  cancel = vi.fn(),
) {
  const callback = vi.mocked(beforeNavigate).mock.calls[0]?.[0];
  if (!callback) throw new Error('Falta el guard de navegación.');
  callback({
    to,
    type: 'goto',
    willUnload,
    cancel,
    from: null,
    shallow: false,
    complete: Promise.resolve(),
  });
  return cancel;
}

function destination(
  id: NonNullable<BeforeNavigate['to']>['route']['id'],
  path: string,
) {
  return {
    route: { id },
    url: new URL(path, 'https://portal.test'),
    params: null,
    scroll: null,
  };
}

it('permite navegar cuando no hay cambios y preserva la redirección de sesión vencida', () => {
  let dirty = false;
  guardChanges(() => dirty, vi.fn());
  expect(navigate(destination('/docs', '/docs'))).not.toHaveBeenCalled();
  dirty = true;
  expect(
    navigate(destination('/login', '/login?session=expired')),
  ).not.toHaveBeenCalled();
  expect(navigate(null, true)).toHaveBeenCalledOnce();
  expect(goto).not.toHaveBeenCalled();
});

it('presenta una sola confirmación y descarta cambios si se acepta el segundo intento', async () => {
  const discard = vi.fn();
  const open = vi.spyOn(dialogs, 'open');
  guardChanges(() => true, discard);
  const docs = destination('/docs', '/docs');
  expect(navigate(docs)).toHaveBeenCalledOnce();
  expect(navigate(docs)).toHaveBeenCalledOnce();
  expect(open).toHaveBeenCalledOnce();
  dialogs.finish('dismissed');
  await Promise.resolve();
  expect(discard).not.toHaveBeenCalled();
  expect(goto).not.toHaveBeenCalled();

  vi.mocked(match).mockResolvedValue({ id: '/docs', params: {} });
  expect(navigate(docs)).toHaveBeenCalledOnce();
  expect(open).toHaveBeenCalledTimes(2);
  dialogs.finish('accepted');
  await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/docs'));
  expect(discard).toHaveBeenCalledOnce();
});

it('utiliza los parámetros al descartar cambios y abrir otro cliente', async () => {
  guardChanges(() => true, vi.fn());
  const route = '/(protected)/customers/[customer_id]';
  vi.mocked(match).mockResolvedValue({
    id: route,
    params: { customer_id: 'other' },
  });
  navigate(destination(route, '/customers/other'));
  dialogs.finish('accepted');
  await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/customers/other'));
});

it('abre el perfil al descartar la edición de estado', async () => {
  guardChanges(() => true, vi.fn());
  const route = '/(protected)/profile';
  vi.mocked(match).mockResolvedValue({ id: route, params: {} });
  navigate(destination(route, '/profile'));
  dialogs.finish('accepted');
  await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/profile'));
});

it('recupera la navegación después de un fallo y asigna destinos externos', async () => {
  const assign = vi.fn();
  vi.stubGlobal('window', { location: { assign } });
  vi.mocked(match)
    .mockResolvedValueOnce({ id: '/login', params: {} })
    .mockResolvedValueOnce(null);
  vi.mocked(goto).mockRejectedValueOnce(new Error('Navegación interrumpida'));
  guardChanges(() => true, vi.fn());
  navigate(destination('/login', '/login'));
  dialogs.finish('accepted');
  await vi.waitFor(() => expect(goto).toHaveBeenCalledWith('/login'));
  const outside = destination(null, 'https://outside.test/');
  navigate(outside);
  dialogs.finish('accepted');
  await vi.waitFor(() => expect(assign).toHaveBeenCalledWith(outside.url));
});
