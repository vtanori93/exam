import { RequestProblem } from './problem';

function waitForRetry(signal: AbortSignal | null | undefined): Promise<void> {
  signal?.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    function abort() {
      clearTimeout(timer);
      const reason: unknown = signal?.reason;
      reject(
        reason instanceof Error
          ? reason
          : new DOMException('Solicitud cancelada.', 'AbortError'),
      );
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, 120);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

export async function request(
  fetcher: typeof fetch,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const read = !init.method || init.method === 'GET';
  const caller = init.signal;
  for (let attempt = 0; ; attempt++) {
    caller?.throwIfAborted();
    const timeout = AbortSignal.timeout(10000);
    const signal = caller ? AbortSignal.any([caller, timeout]) : timeout;
    const retry = read && attempt === 0;
    try {
      const response = await fetcher(path, { ...init, signal });
      caller?.throwIfAborted();
      if (
        !retry ||
        ![502, 503, 504].includes(response.status) ||
        response.headers.has('Retry-After')
      )
        return response;
      void response.body?.cancel().catch(() => undefined);
    } catch (error) {
      caller?.throwIfAborted();
      if (!retry) {
        const expired =
          timeout.aborted ||
          (error instanceof DOMException && error.name === 'TimeoutError');
        throw new RequestProblem(expired ? 504 : 503, {
          code: expired ? 'upstream_timeout' : 'unavailable',
          message: expired
            ? 'El servicio tardó demasiado en responder.'
            : 'No se pudo conectar con el servicio.',
          errors: [],
        });
      }
    }
    await waitForRetry(caller);
  }
}
