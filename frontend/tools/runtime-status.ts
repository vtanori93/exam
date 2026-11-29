import { argv } from 'node:process';
import { setTimeout } from 'node:timers/promises';
import { nodeConfiguration } from '../node-configuration.ts';

const telemetryEndpoints = [
  'http://collector:9464/metrics',
  'http://loki:3100/ready',
  'http://tempo:3200/ready',
  'http://prometheus:9090/-/ready',
  'http://grafana:3000/api/health',
];

async function responds(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
}

async function observeReadiness(): Promise<boolean> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const results = await Promise.all(telemetryEndpoints.map(responds));
    if (results.every(Boolean)) return true;
    if (attempt < 29) await setTimeout(1000);
  }
  return false;
}

switch (argv[2] ?? '') {
  case 'origin':
    console.log(nodeConfiguration().origin);
    break;
  case 'health':
    process.exitCode = (await responds(
      `http://127.0.0.1:${nodeConfiguration().port}/api/health`,
    ))
      ? 0
      : 1;
    break;
  case 'observability':
    process.exitCode = (await observeReadiness()) ? 0 : 1;
    break;
  default:
    throw new Error('Consulta de estado inválida.');
}
