function port(name: string, fallback: number, maximum = 65535) {
  return (input: string | undefined): number => {
    const value = input === undefined ? fallback : Number(input);
    if (!Number.isInteger(value) || value < 1 || value > maximum) {
      throw new Error(`${name}: se espera un entero entre 1 y ${maximum}.`);
    }
    return value;
  };
}

function http(name: string, fallback: string, origin = false) {
  return (input: string | undefined): string => {
    try {
      const url = new URL(input ?? fallback);
      if (
        !['https:', 'http:'].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.hash ||
        url.search ||
        (origin && url.pathname !== '/')
      )
        throw new Error();
      return origin ? url.origin : url.href;
    } catch {
      throw new Error(
        `${name}: se espera una URL HTTP válida sin credenciales.`,
      );
    }
  };
}

export const schemas = {
  FRONTEND_ORIGIN: http('FRONTEND_ORIGIN', 'http://localhost:3000', true),
  FRONTEND_API_URL: http('FRONTEND_API_URL', 'http://backend:8000'),
  FRONTEND_API_TIMEOUT_MS: port('FRONTEND_API_TIMEOUT_MS', 5000, 60000),
  FRONTEND_INTERNAL_PORT: port('FRONTEND_INTERNAL_PORT', 3000),
  FRONTEND_HOST(input: string | undefined): string {
    const host = input ?? '0.0.0.0';
    if (!/^[\w:.-]+$/.test(host))
      throw new Error('FRONTEND_HOST: host inválido.');
    return host;
  },
  FRONTEND_COOKIE_SECURE(input: string | undefined): 'auto' | 'always' {
    if (input === undefined || input === 'auto') return 'auto';
    if (input === 'always') return 'always';
    throw new Error('FRONTEND_COOKIE_SECURE: usa auto o always.');
  },
  INFRA_OTEL_ENDPOINT(input: string | undefined): string | undefined {
    return input ? http('INFRA_OTEL_ENDPOINT', '')(input) : undefined;
  },
  INFRA_ENVIRONMENT(input: string | undefined): string {
    const value = input ?? 'local';
    if (!/^[\w-]{1,32}$/.test(value))
      throw new Error('INFRA_ENVIRONMENT: entorno inválido.');
    return value;
  },
};
