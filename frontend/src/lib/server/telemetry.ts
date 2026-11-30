import {
  context,
  logs,
  metrics,
  propagation,
  SeverityNumber,
  SpanKind,
  SpanStatusCode,
  trace,
} from '@opentelemetry/api';

const scope = 'customer.portal';
const tracer = trace.getTracer(scope);
const meter = metrics.getMeter(scope);
const requests = meter.createCounter('portal.http.requests');
const duration = meter.createHistogram('portal.http.duration', { unit: 'ms' });
const browserEvents = meter.createCounter('portal.browser.events');
const browserDropped = meter.createCounter('portal.browser.dropped');
const browserValue = meter.createHistogram('portal.browser.value', {
  advice: {
    explicitBucketBoundaries: [
      0, 0.025, 0.05, 0.1, 0.15, 0.25, 0.5, 1, 50, 100, 150, 200, 300, 500,
      1000, 2000, 2500, 3000, 4000, 5000, 10000, 30000,
    ],
  },
});
const taskDuration = meter.createHistogram('portal.browser.task.duration', {
  unit: 'ms',
});
const logger = logs.getLogger(scope);
const methods = ['GET', 'POST', 'PATCH', 'HEAD', 'OPTIONS'];

export function incomingRequest(
  route: string,
  method: string,
  traceparent: string | null,
  handler: () => Promise<Response>,
) {
  const parent = propagation.extract(context.active(), {
    traceparent: traceparent ?? '',
  });
  return measure(route, method, SpanKind.SERVER, handler, parent);
}

export function outgoingRequest(
  path: string,
  method: string,
  headers: Headers,
  handler: () => Promise<Response>,
) {
  const queryStart = path.indexOf('?');
  const route = (queryStart === -1 ? path : path.slice(0, queryStart)).replace(
    /(\/customers\/)[^/]+/,
    '$1{customer_id}',
  );
  return measure(route, method, SpanKind.CLIENT, () => {
    const carrier: Record<string, string> = {};
    propagation.inject(context.active(), carrier);
    if (carrier.traceparent) headers.set('traceparent', carrier.traceparent);
    return handler();
  });
}

function measure(
  route: string,
  method: string,
  kind: SpanKind,
  handler: () => Promise<Response>,
  parent = context.active(),
) {
  const normalized = methods.includes(method) ? method : 'OTHER';
  return tracer.startActiveSpan(
    `${normalized} ${route}`,
    { kind },
    parent,
    async (span) => {
      const start = performance.now();
      let status = 500;
      let requestId: string | null = null;
      try {
        const response = await handler();
        status = response.status;
        requestId = response.headers.get('x-request-id');
        return response;
      } finally {
        const elapsed = performance.now() - start;
        const labels = {
          method: normalized,
          route,
          status_class: `${Math.floor(status / 100)}xx`,
          direction: kind === SpanKind.SERVER ? 'inbound' : 'outbound',
        };
        span.setAttributes({
          'http.route': route,
          'http.response.status_code': status,
        });
        if (status >= 500) span.setStatus({ code: SpanStatusCode.ERROR });
        requests.add(1, labels);
        duration.record(elapsed, labels);
        writeLog('Solicitud HTTP completada', {
          ...labels,
          status,
          duration_ms: elapsed,
          ...(requestId ? { request_id: requestId } : {}),
        });
        span.end();
      }
    },
  );
}

export function recordBrowser(
  kind: string,
  sample: string,
  segment: {
    viewport: string;
    input: string;
    browser: string;
    operation?: string;
  },
  value?: number,
) {
  const labels = { kind, sample, version: __PORTAL_VERSION__, ...segment };
  browserEvents.add(1, labels);
  if (value !== undefined)
    (segment.operation ? taskDuration : browserValue).record(value, labels);
  writeLog('Evento del navegador', labels);
}

export function recordBrowserDrop(
  group: 'errors' | 'vitals' | 'experience',
): void {
  browserDropped.add(1, { group });
}

function writeLog(event: string, attributes: Record<string, string | number>) {
  const active = trace.getActiveSpan()?.spanContext();
  logger.emit({
    body: JSON.stringify({
      ...attributes,
      event,
      time: new Date().toISOString(),
      level: 'INFO',
      service: 'customer-bff',
      trace_id: active?.traceId,
      span_id: active?.spanId,
    }),
    context: context.active(),
    attributes,
    severityNumber: SeverityNumber.INFO,
  });
}
