import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { env } from 'node:process';

const input = readFileSync(0, 'utf8');
const separator = input.indexOf('\n');
if (separator < 0)
  throw new Error('Faltan credenciales sintéticas de navegador.');
writeFileSync('/tmp/customer-e2e-password', input.slice(0, separator), {
  mode: 0o600,
});
writeFileSync('/tmp/customer-e2e-expired', input.slice(separator + 1), {
  mode: 0o600,
});

const argsByMode = new Map([
  ['ui', ['tests/e2e/ui.spec.ts']],
  ['accessibility', ['--grep', 'accessibility']],
  ['responsive', ['--grep', 'responsive']],
  ['visual', ['--grep', 'visual directory']],
  ['zoom', ['tests/e2e/zoom.spec.ts']],
  ['all', ['--grep-invert', 'zoom real']],
]);
const args = argsByMode.get(env.E2E_MODE ?? 'all');
if (!args) throw new Error('Modo E2E inválido.');
if (env.UPDATE_VISUAL === '1') args.push('--update-snapshots=all');

const sync = spawnSync('./node_modules/.bin/svelte-kit', ['sync'], {
  stdio: 'inherit',
});
if (sync.error) throw sync.error;
if (sync.status !== 0) process.exit(sync.status ?? 1);

const checks = spawnSync('npm', ['run', 'e2e', '--', ...args], {
  stdio: 'inherit',
});
if (checks.error) throw checks.error;
process.exitCode = checks.status ?? 1;
