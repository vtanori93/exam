import { isRecord } from '#lib/shared/problem.ts';
import type { RequestHandler } from './$types';
import { checkWrite } from '#lib/server/bff.ts';
import { problem } from '#lib/server/backend.ts';
import { recordBrowser, recordBrowserDrop } from '#lib/server/telemetry.ts';
import {
  browserEventLimit,
  browserEvents,
  browserSamples,
  browserFamilies,
  taskOperations,
  browserValueLimit,
  viewportClasses,
  inputClasses,
} from '#lib/shared/browser-events.ts';

let windowEnds = 0;
const quotas = { errors: 24, vitals: 32, experience: 64 };
const counts = { errors: 0, vitals: 0, experience: 0 };

export const POST: RequestHandler = async (event) => {
  const invalid = checkWrite(event, 'application/json');
  if (invalid) return invalid;

  const reader = event.request.body?.getReader();
  if (!reader) return problem(422, 'Evento inválido.');
  const decoder = new TextDecoder();
  let size = 0;
  let body = '';
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > browserEventLimit) {
      void reader.cancel().catch(() => undefined);
      return problem(413, 'El evento excede el tamaño permitido.');
    }
    body += decoder.decode(chunk.value, { stream: true });
  }

  let data: unknown;
  try {
    data = JSON.parse(body + decoder.decode());
  } catch {
    return problem(422, 'Evento inválido.');
  }
  if (!isRecord(data)) return problem(422, 'Evento inválido.');
  const { kind, sample, value, viewport, input, browser, operation } = data;
  if (
    typeof kind !== 'string' ||
    !browserEvents.some((eventKind) => eventKind === kind) ||
    typeof sample !== 'string' ||
    !browserSamples.some((entry) => entry === sample) ||
    (viewport !== undefined &&
      !viewportClasses.some((item) => item === viewport)) ||
    (input !== undefined && !inputClasses.some((item) => item === input)) ||
    (browser !== undefined &&
      !browserFamilies.some((item) => item === browser)) ||
    Object.keys(data).some(
      (key) =>
        ![
          'kind',
          'sample',
          'value',
          'viewport',
          'input',
          'browser',
          'operation',
        ].includes(key),
    )
  )
    return problem(422, 'Evento inválido.');

  const vital = kind === 'LCP' || kind === 'CLS' || kind === 'INP';
  const task = kind === 'task_completed' || kind === 'task_failed';
  if (
    task
      ? !taskOperations.some((item) => item === operation)
      : operation !== undefined
  )
    return problem(422, 'Operación de telemetría inválida.');
  if (
    vital || task
      ? typeof value !== 'number' ||
        !Number.isFinite(value) ||
        value < 0 ||
        value > browserValueLimit
      : value !== undefined
  ) {
    return problem(422, 'Medición inválida.');
  }
  const group = vital
    ? 'vitals'
    : kind === 'js_error' || kind === 'unhandled_rejection'
      ? 'errors'
      : 'experience';
  const now = Date.now();
  if (now >= windowEnds) {
    windowEnds = now + 60000;
    counts.errors = 0;
    counts.vitals = 0;
    counts.experience = 0;
  }
  if (counts[group] >= quotas[group]) {
    recordBrowserDrop(group);
    return problem(429, 'Se alcanzó el límite de telemetría.', {
      retryAfter: Math.ceil((windowEnds - now) / 1000),
    });
  }
  counts[group]++;
  recordBrowser(
    kind,
    sample,
    {
      viewport: typeof viewport === 'string' ? viewport : 'unknown',
      input: typeof input === 'string' ? input : 'unknown',
      browser: typeof browser === 'string' ? browser : 'unknown',
      ...(typeof operation === 'string' ? { operation } : {}),
    },
    typeof value === 'number' ? value : undefined,
  );
  return new Response(null, { status: 204 });
};
