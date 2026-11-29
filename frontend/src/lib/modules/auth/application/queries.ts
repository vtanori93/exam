import type { SessionPort } from '../domain/session';

export function identify(port: Pick<SessionPort, 'identify'>, token: string) {
  return port.identify(token);
}
