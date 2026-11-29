export interface ApiProblemOptions {
  oauth?: boolean;
  retryAfter?: number;
  headers?: Headers;
  traceId?: string | null;
}

export function requestIdentifier(value: unknown): string | undefined {
  return typeof value === 'string' && /^[a-f0-9]{32}$/i.test(value)
    ? value
    : undefined;
}

export function publicApiHeaders(source?: Headers): Headers {
  const headers = new Headers();
  for (const name of [
    'allow',
    'www-authenticate',
    'retry-after',
    'x-total-count',
    'x-request-id',
  ]) {
    const value = source?.get(name);
    if (value !== undefined && value !== null) headers.set(name, value);
  }
  return headers;
}

export function apiProblem(
  status: number,
  message: string,
  options?: ApiProblemOptions,
) {
  const headers = publicApiHeaders(options?.headers);
  const requestId =
    requestIdentifier(headers.get('X-Request-Id')) ??
    crypto.randomUUID().replaceAll('-', '');
  headers.set('X-Request-Id', requestId);
  if (status === 401 && !options?.oauth && !headers.has('WWW-Authenticate'))
    headers.set('WWW-Authenticate', 'Bearer');
  if (options?.retryAfter !== undefined)
    headers.set('Retry-After', String(options.retryAfter));
  const codes: Record<number, string> = {
    400: 'bad_request',
    401: 'unauthorized',
    403: 'forbidden',
    404: 'not_found',
    405: 'method_not_allowed',
    408: 'request_timeout',
    413: 'payload_too_large',
    415: 'unsupported_media_type',
    422: 'validation_error',
    429: 'rate_limited',
    500: 'internal_error',
    502: 'invalid_upstream',
    503: 'unavailable',
    504: 'upstream_timeout',
  };
  const stableCode =
    options?.oauth && status === 400
      ? 'invalid_request'
      : (codes[status] ?? 'http_error');
  return Response.json(
    options?.oauth
      ? { error: stableCode, error_description: message }
      : {
          success: false,
          data: null,
          error: { code: stableCode, message, details: [] },
          meta: {
            request_id: requestId,
            trace_id: options?.traceId ?? null,
            timestamp: new Date().toISOString(),
            pagination: null,
          },
        },
    { status, headers },
  );
}
