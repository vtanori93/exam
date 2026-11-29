import { isRecord } from '#lib/shared/problem.ts';
import {
  browserEventLimit,
  browserSchema,
} from '#lib/shared/browser-events.ts';
const errorContent = {
  'application/json': { schema: { $ref: '#/components/schemas/ErrorOutput' } },
};

export function bffSpec(spec: unknown) {
  if (
    !isRecord(spec) ||
    !isRecord(spec.info) ||
    typeof spec.openapi !== 'string' ||
    !isRecord(spec.paths)
  )
    return null;
  spec.info.title = 'API del panel de clientes';
  spec.servers = [{ url: '/api' }];
  const schemes = isRecord(spec.components)
    ? spec.components.securitySchemes
    : undefined;
  if (isRecord(schemes)) {
    for (const scheme of Object.values(schemes)) {
      const flow =
        isRecord(scheme) && isRecord(scheme.flows)
          ? scheme.flows.password
          : undefined;
      if (isRecord(flow) && flow.tokenUrl === '/auth/token')
        flow.tokenUrl = '/api/auth/token';
    }
  }
  for (const [route, path] of Object.entries(spec.paths)) {
    const content =
      route === '/auth/token'
        ? {
            'application/json': {
              schema: { $ref: '#/components/schemas/OAuthError' },
            },
          }
        : errorContent;
    if (!isRecord(path)) return null;
    for (const method of ['get', 'post', 'patch']) {
      const operation = path[method];
      if (operation === undefined) continue;
      if (!isRecord(operation) || !isRecord(operation.responses)) return null;
      operation.responses['503'] ??= {
        description: 'La API de clientes no está disponible.',
        content,
      };
      operation.responses['502'] = {
        description: 'La API devolvió una respuesta inválida.',
        content,
      };
      operation.responses['504'] = {
        description: 'La API excedió el tiempo de respuesta.',
        content,
      };
      if (method === 'get') continue;
      operation.responses['403'] = {
        description: 'Origen no permitido.',
        content,
      };
      operation.responses['415'] = {
        description: 'Tipo de contenido no admitido.',
        content,
      };
    }
  }
  spec.paths['/telemetry'] = {
    post: {
      summary: 'Recibir telemetría del navegador',
      description: `Admite de forma anónima eventos del mismo origen de hasta ${browserEventLimit} bytes. Límite global de 120 solicitudes por minuto por proceso. El valor numérico es obligatorio para vitales y se omite en errores.`,
      security: [],
      requestBody: {
        required: true,
        content: { 'application/json': { schema: browserSchema } },
      },
      responses: {
        '204': { description: 'Evento recibido.' },
        '403': { description: 'Origen no permitido.', content: errorContent },
        '413': {
          description: 'Evento demasiado grande.',
          content: errorContent,
        },
        '415': {
          description: 'Tipo de contenido no admitido.',
          content: errorContent,
        },
        '422': {
          description: 'Formato o valor inválido.',
          content: errorContent,
        },
        '429': {
          description: 'Límite de eventos alcanzado.',
          content: errorContent,
        },
      },
    },
  };
  return spec;
}
