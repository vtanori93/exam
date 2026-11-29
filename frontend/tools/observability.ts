import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { randomBytes } from 'node:crypto';
import { env, argv } from 'node:process';
import {
  array,
  frontend,
  object,
  request,
  responseObject,
} from './http-check.ts';
import { nodeConfiguration } from '../node-configuration.ts';
import { setTimeout } from 'node:timers/promises';

const bff = frontend.origin;
const collector = 'http://collector:4318';
const prometheus = 'http://prometheus:9090';
const traceId = randomBytes(16).toString('hex');
const sensitive = 'synthetic-sensitive-' + randomBytes(8).toString('hex');
const headers = {
  Origin: nodeConfiguration().origin,
  'Content-Type': 'application/x-www-form-urlencoded',
  traceparent: `00-${traceId}-${randomBytes(8).toString('hex')}-01`,
};
const login = () =>
  request(bff + '/api/auth/token', {
    method: 'POST',
    headers,
    body: new URLSearchParams({
      username: `synthetic-observe-${traceId}`,
      password: sensitive,
    }),
  });

if (argv[2] === 'degraded') {
  await assert.rejects(() => request(collector));
  assert.equal((await request(bff + '/api/health')).status, 200);
  assert.equal((await login()).status, 400);
  console.log('Continuidad comprobada con el Collector detenido.');
} else {
  const counter =
    'sum(portal_http_requests_total{service_name="customer-backend",route="/auth/token",status_class="4xx"})';
  const before = await metric(counter);
  assert.equal((await request(bff + '/api/health')).status, 200);
  assert.equal((await login()).status, 400);
  const event = await request(bff + '/api/telemetry', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'LCP', sample: 'laboratory', value: 125 }),
  });
  assert.equal(event.status, 204);
  const dialog = await request(bff + '/api/telemetry', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind: 'dialog_confirmation',
      sample: 'laboratory',
      viewport: 'compact',
      input: 'coarse',
    }),
  });
  assert.equal(dialog.status, 204);

  const overflow = await request(bff + '/api/telemetry', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind: 'horizontal_overflow',
      sample: 'laboratory',
      viewport: 'compact',
      input: 'coarse',
    }),
  });
  assert.equal(overflow.status, 204);

  const task = await request(bff + '/api/telemetry', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind: 'task_completed',
      operation: 'customer-list',
      value: 137,
      sample: 'laboratory',
      viewport: 'compact',
      input: 'coarse',
      browser: 'chromium',
    }),
  });
  assert.equal(task.status, 204);
  const password = env.GF_SECURITY_ADMIN_PASSWORD;
  assert.ok(password, 'Falta GF_SECURITY_ADMIN_PASSWORD.');
  const authorization =
    'Basic ' + Buffer.from('operator:' + password).toString('base64');
  const dashboard = await request(
    'http://grafana:3000/api/dashboards/uid/customer-portal',
    {
      headers: { Authorization: authorization },
    },
  );
  assert.equal(dashboard.status, 200);
  assert.ok(
    array(object((await responseObject(dashboard)).dashboard).panels).length >=
      8,
  );

  const logQuery = new URLSearchParams({
    query: `{service_name=~"customer-bff|customer-backend"} | trace_id="${traceId}"`,
    start: String(BigInt(Date.now() - 120000) * 1000000n),
  });
  for (let attempt = 0; ; attempt += 1) {
    const spans = await request('http://tempo:3200/api/traces/' + traceId, {
      headers: { Accept: 'application/json' },
    });
    const trace = spans.ok ? await spans.text() : '';
    const logs = await request(
      'http://loki:3100/loki/api/v1/query_range?' + logQuery.toString(),
    );
    assert.ok(logs.ok, await logs.clone().text());
    const records = JSON.stringify(
      object((await responseObject(logs)).data).result,
    );
    const browser = await metric(
      'sum(portal_browser_events_total{kind="LCP",sample="laboratory"})',
    );
    const popup = await metric(
      'sum(portal_browser_events_total{kind="dialog_confirmation",sample="laboratory",viewport="compact",input="coarse"})',
    );
    const measuredTasks = await metric(
      'sum(portal_browser_task_duration_milliseconds_count{operation="customer-list",sample="laboratory",browser="chromium",version!=""})',
    );
    const layout = await metric(
      'sum(portal_browser_events_total{kind="horizontal_overflow",sample="laboratory",viewport="compact",input="coarse"})',
    );
    const after = await metric(counter);
    assert.ok(!trace.includes(sensitive) && !records.includes(sensitive));
    if (
      ['customer-bff', 'customer-backend', 'PostgreSQL'].every((item) =>
        trace.includes(item),
      ) &&
      [
        'customer-bff',
        'customer-backend',
        traceId,
        'Evento del navegador',
      ].every((item) => records.includes(item)) &&
      browser >= 1 &&
      measuredTasks >= 1 &&
      popup >= 1 &&
      layout >= 1 &&
      after > before
    ) {
      console.log(
        `Traza BFF/API/SQL, registros, métricas y evento de laboratorio verificados: ${traceId}`,
      );
      break;
    }
    assert.ok(
      attempt < 24,
      `La canalización no entregó las tres señales. Traza: ${traceId}. Traza disponible: ${trace.length > 0}. Registros: ${records.length}. Métrica: ${before} → ${after}. Navegador: ${browser}.`,
    );
    await setTimeout(1250);
  }
}

async function metric(query: string): Promise<number> {
  const response = await request(
    prometheus + '/api/v1/query?' + new URLSearchParams({ query }).toString(),
  );
  assert.ok(response.ok);
  const result = array(object((await responseObject(response)).data).result);
  if (!result.length) return 0;
  const sample = array(object(result[0]).value)[1];
  assert.ok(typeof sample === 'string');
  return Number(sample);
}
