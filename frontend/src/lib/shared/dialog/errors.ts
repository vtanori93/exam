import { RequestProblem, retryMessage } from '../problem';
import type { DialogRequest } from './controller';

export function feedbackDialog(
  kind: 'success' | 'info' | 'error',
  message: string,
  details: NonNullable<DialogRequest['details']> = [],
  title = {
    success: 'Operación completada',
    info: 'Aviso',
    error: 'No se completó la operación',
  }[kind],
): DialogRequest {
  return { kind, key: 'feedback:' + message, title, message, details };
}

export function errorDialog(
  operation: string,
  failure: unknown,
  retry = false,
): DialogRequest {
  const problem = failure instanceof RequestProblem ? failure : undefined;
  const status = problem?.status ?? 0;
  const page = operation === 'page' || operation === 'customer-detail';
  const descriptions: Record<number, string> = {
    400:
      operation === 'login'
        ? 'Revisa tu usuario y contraseña e inténtalo otra vez.'
        : 'Revisa la información de la solicitud.',
    401:
      operation === 'login'
        ? 'Revisa tu usuario y contraseña e inténtalo otra vez.'
        : 'Tu sesión terminó. Ingresa de nuevo para continuar.',
    403: page
      ? 'Tu cuenta o esta solicitud no tiene permiso para abrir la página. Vuelve al portal para continuar.'
      : 'Tu cuenta o esta solicitud no tiene permiso para continuar. Abre el portal en su dirección habitual.',
    404:
      operation === 'page'
        ? 'Es posible que la dirección haya cambiado. Vuelve al portal para continuar.'
        : operation === 'customer-list'
          ? 'No se encontró la ruta del directorio.'
          : 'El recurso solicitado ya no está disponible.',
    405: 'La operación solicitada no está disponible.',
    413: 'La solicitud excede el tamaño permitido.',
    415: 'El formato de la solicitud no está admitido.',
    409: 'La operación entra en conflicto con datos existentes. Revisa los campos señalados.',
    422: 'Corrige los campos señalados antes de volver a enviar.',
    429: retryMessage(problem?.problem.retryUntil),
    502: 'El servicio devolvió una respuesta inválida.',
    504: 'El servicio tardó demasiado en responder.',
  };
  const description =
    descriptions[status] ??
    (page
      ? 'Volver al portal te permite continuar desde el inicio.'
      : status >= 400 && status < 500
        ? 'No se pudo aceptar la solicitud. Revisa los datos e inténtalo de nuevo.'
        : retry
          ? 'No se pudo consultar el servicio. Puedes volver a intentarlo.'
          : 'No se pudo verificar el resultado. Consulta el estado antes de repetir la operación.');
  const requestId = problem?.problem.requestId;
  return {
    kind: 'error',
    key:
      status === 401 && operation !== 'login'
        ? 'session-expired'
        : `${operation}:${status}`,
    title:
      status === 403
        ? 'Acceso restringido'
        : status === 404
          ? 'Página no disponible'
          : page
            ? 'No pudimos abrir esta página'
            : status === 422
              ? 'Revisa el formulario'
              : 'No se completó la operación',
    message:
      status >= 500 && requestId
        ? `${description} Folio: ${requestId}.`
        : description,
    ...(problem?.problem.errors.length
      ? { details: problem.problem.errors }
      : {}),
    ...(page
      ? { recovery: 'Volver al portal' }
      : retry && (status === 0 || status >= 500)
        ? { recovery: 'Volver a intentar' }
        : {}),
  };
}
