import { existsSync, readFileSync } from 'node:fs';
import { env } from 'node:process';
import { fileURLToPath } from 'node:url';
import { schemas } from './src/configuration.ts';

const file = fileURLToPath(new URL('./.env', import.meta.url));
export function readConfigurationFile(text: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const match = /^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/.exec(line);
    const key = match?.[1];
    const raw = match?.[2];
    if (!key || raw === undefined || values.has(key))
      throw new Error(
        `frontend/.env, línea ${index + 1}: asignación inválida o duplicada.`,
      );
    const quoted = /^(['"])((?:\\.|.)*?)\1\s*(?:#.*)?$/.exec(raw);
    if (/^['"]/.test(raw) && !quoted)
      throw new Error(`frontend/.env: comillas inválidas para ${key}.`);
    const value =
      quoted && quoted[1] && quoted[2] !== undefined
        ? quoted[2]
            .replaceAll('\\' + quoted[1], quoted[1])
            .replaceAll('\\\\', '\\')
        : (raw.split(/\s+#/, 1)[0]?.trimEnd() ?? '');
    values.set(key, value);
  }
  return values;
}

if (existsSync(file)) {
  for (const [key, value] of readConfigurationFile(
    readFileSync(file, 'utf8'),
  )) {
    if (Object.hasOwn(schemas, key)) env[key] ??= value;
  }
}

export function nodeConfiguration() {
  return {
    origin: schemas.FRONTEND_ORIGIN(env.FRONTEND_ORIGIN),
    apiUrl: schemas.FRONTEND_API_URL(env.FRONTEND_API_URL),
    timeoutMs: schemas.FRONTEND_API_TIMEOUT_MS(env.FRONTEND_API_TIMEOUT_MS),
    cookieSecure: schemas.FRONTEND_COOKIE_SECURE(env.FRONTEND_COOKIE_SECURE),
    host: schemas.FRONTEND_HOST(env.FRONTEND_HOST),
    port: schemas.FRONTEND_INTERNAL_PORT(env.FRONTEND_INTERNAL_PORT),
    telemetry: schemas.INFRA_OTEL_ENDPOINT(env.INFRA_OTEL_ENDPOINT),
    environment: schemas.INFRA_ENVIRONMENT(env.INFRA_ENVIRONMENT),
  };
}

export function configureAdapter() {
  const config = nodeConfiguration();
  env.ORIGIN = config.origin;
  env.HOST = config.host;
  env.PORT = String(config.port);
  return config;
}
