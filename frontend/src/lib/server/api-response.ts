import { publicApiHeaders } from '#lib/shared/api-error.ts';
import { businessEnvelope, isRecord, oauthError } from '#lib/shared/problem.ts';
import { problem } from './backend';

const invalidResponse = 'La API devolvió una respuesta inválida.';

const fallbackMessages: Record<number, string> = {
  400: 'Revisa la información de la solicitud.',
  401: 'Inicia sesión para continuar.',
  403: 'La solicitud no está permitida.',
  404: 'El recurso solicitado no existe.',
  405: 'El método no está permitido.',
  413: 'La solicitud excede el tamaño permitido.',
  415: 'El tipo de contenido no está permitido.',
  422: 'Revisa los datos proporcionados.',
  429: 'Se alcanzó el límite de solicitudes.',
  500: 'Ocurrió un error interno.',
  502: invalidResponse,
  503: 'El servicio no está disponible.',
  504: 'El servicio tardó demasiado en responder.',
};

export async function normalizeApiResponse(
  path: string,
  response: Response,
): Promise<Response> {
  if (
    response.status === 204 ||
    response.status === 205 ||
    (response.status >= 300 && response.status < 400)
  )
    return response;
  if (response.ok && path === '/api/openapi.json') return response;
  const oauth = path === '/api/auth/token';
  const body: unknown = await response.json().catch(() => undefined);
  const envelope = businessEnvelope(body);
  const headers = publicApiHeaders(response.headers);
  if (envelope && !oauth)
    headers.set('X-Request-Id', String(envelope.meta.request_id));
  if (response.ok) {
    const valid = oauth
      ? isRecord(body) &&
        Object.keys(body).length === 3 &&
        typeof body.access_token === 'string' &&
        body.access_token.length > 0 &&
        body.token_type === 'bearer' &&
        typeof body.expires_in === 'number' &&
        Number.isSafeInteger(body.expires_in) &&
        body.expires_in > 0
      : path === '/api/health'
        ? isRecord(body) &&
          Object.keys(body).length === 1 &&
          body.status === 'ok'
        : envelope?.success === true;
    if (valid) return Response.json(body, { status: response.status, headers });
    return problem(502, invalidResponse, { oauth, headers });
  }

  if (oauth ? oauthError(body) : envelope?.success === false)
    return Response.json(body, { status: response.status, headers });
  return problem(
    response.status,
    fallbackMessages[response.status] ?? 'No se pudo completar la solicitud.',
    { oauth, headers },
  );
}
