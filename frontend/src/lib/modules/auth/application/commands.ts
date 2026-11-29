import type { SessionPort } from '../domain/session';

export function login(
  port: Pick<SessionPort, 'issue'>,
  username: string,
  password: string,
) {
  return port.issue(username.trim(), password);
}
