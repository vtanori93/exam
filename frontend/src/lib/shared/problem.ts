import { requestIdentifier } from './api-error.ts';

export interface Problem {
  message: string;
  errors: { field: string; message: string; code?: string }[];
  code?: string;
  retryUntil?: number;
  requestId?: string;
}

export class RequestProblem extends Error {
  readonly status: number;
  readonly problem: Problem;

  constructor(status: number, problem: Problem) {
    super(problem.message);
    this.status = status;
    this.problem = problem;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function fieldError(value: unknown): value is Problem['errors'][number] {
  return (
    isRecord(value) &&
    typeof value.field === 'string' &&
    typeof value.message === 'string'
  );
}

export function retryDeadline(
  header: string | null,
  now = Date.now(),
): number | undefined {
  if (!header) return undefined;
  const value = header.trim();
  const deadline = /^\d+$/.test(value)
    ? now + Number(value) * 1000
    : Date.parse(value);
  return Number.isSafeInteger(deadline) && deadline > now
    ? deadline
    : undefined;
}

export function retryMessage(deadline?: number): string {
  const seconds =
    deadline === undefined ? 0 : Math.ceil((deadline - Date.now()) / 1000);
  return seconds > 0
    ? `Espera ${seconds} s antes de volver a intentar.`
    : 'Espera antes de volver a intentar.';
}

export function businessEnvelope(value: unknown) {
  if (
    !isRecord(value) ||
    Object.keys(value).length !== 4 ||
    !isRecord(value.meta) ||
    Object.keys(value.meta).length !== 4 ||
    !requestIdentifier(value.meta.request_id) ||
    typeof value.meta.timestamp !== 'string' ||
    !Number.isFinite(Date.parse(value.meta.timestamp)) ||
    (value.meta.trace_id !== null && !requestIdentifier(value.meta.trace_id))
  )
    return undefined;

  if (
    value.success === true &&
    Object.hasOwn(value, 'data') &&
    value.error === null &&
    (value.meta.pagination === null || isRecord(value.meta.pagination))
  )
    return {
      success: true as const,
      data: value.data,
      meta: value.meta,
      pagination: value.meta.pagination,
    };

  if (
    value.success === false &&
    value.data === null &&
    value.meta.pagination === null &&
    isRecord(value.error) &&
    Object.keys(value.error).length === 3 &&
    typeof value.error.code === 'string' &&
    typeof value.error.message === 'string' &&
    Array.isArray(value.error.details) &&
    value.error.details.every(
      (detail: unknown) =>
        isRecord(detail) &&
        Object.keys(detail).length === 3 &&
        typeof detail.code === 'string' &&
        typeof detail.field === 'string' &&
        typeof detail.message === 'string',
    )
  )
    return { success: false as const, error: value.error, meta: value.meta };

  return undefined;
}

export function oauthError(value: unknown): boolean {
  return (
    isRecord(value) &&
    Object.keys(value).length === 2 &&
    typeof value.error === 'string' &&
    typeof value.error_description === 'string'
  );
}

function responseProblem(response: Response, body: unknown): RequestProblem {
  const enveloped =
    isRecord(body) &&
    body.success === false &&
    body.data === null &&
    isRecord(body.error)
      ? body.error
      : undefined;
  const oauth =
    isRecord(body) && typeof body.error === 'string' ? body : undefined;
  const description = oauth?.error_description;
  const details = enveloped?.details;
  const code = enveloped?.code ?? oauth?.error;
  const retryUntil = retryDeadline(response.headers.get('retry-after'));
  const requestId =
    requestIdentifier(response.headers.get('x-request-id')) ??
    (isRecord(body) && isRecord(body.meta)
      ? requestIdentifier(body.meta.request_id)
      : undefined);
  const message =
    response.status === 429
      ? retryMessage(retryUntil)
      : code === 'invalid_grant'
        ? 'Revisa tu usuario y contraseña.'
        : typeof enveloped?.message === 'string'
          ? enveloped.message
          : typeof description === 'string'
            ? description
            : 'No se pudo completar la solicitud.';
  return new RequestProblem(response.ok ? 502 : response.status, {
    message,
    errors: Array.isArray(details) ? details.filter(fieldError) : [],
    ...(typeof code === 'string' ? { code } : {}),
    ...(retryUntil === undefined ? {} : { retryUntil }),
    ...(requestId === undefined ? {} : { requestId }),
  });
}

export async function readBusiness<T>(
  response: Response,
  validate: (value: unknown) => value is T,
) {
  const body: unknown = await response.json().catch((): undefined => undefined);
  const envelope = businessEnvelope(body);
  if (response.ok && envelope?.success && validate(envelope.data))
    return { data: envelope.data, pagination: envelope.pagination };
  throw responseProblem(response, body);
}

export async function readResponse<T>(
  response: Response,
  validate: (value: unknown) => value is T,
  protocol: 'business' | 'oauth' = 'business',
): Promise<T> {
  if (protocol === 'business')
    return (await readBusiness(response, validate)).data;
  const body: unknown = await response.json().catch((): undefined => undefined);
  if (response.ok && validate(body)) return body;
  throw responseProblem(response, body);
}
