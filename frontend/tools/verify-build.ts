import { gzipSync } from 'node:zlib';
import { log } from 'node:console';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { isRecord } from '../src/lib/shared/problem.ts';

const parsed: unknown = JSON.parse(
  readFileSync('.svelte-kit/output/client/.vite/manifest.json', 'utf8'),
);
assert.ok(isRecord(parsed), 'Manifiesto inválido.');
const manifest = parsed;
const swagger = Object.keys(manifest).find((entry) =>
  entry.endsWith('/swagger-ui-client.ts'),
);
assert.ok(swagger, 'Falta el fragmento de Swagger.');
const documentation = Object.values(manifest).find(
  (entry) =>
    isRecord(entry) &&
    Array.isArray(entry.dynamicImports) &&
    entry.dynamicImports.includes(swagger),
);
assert.ok(
  documentation,
  'La página de documentación debe cargar Swagger de forma diferida.',
);
assert.ok(
  !Object.values(manifest).some(
    (entry) =>
      isRecord(entry) &&
      Array.isArray(entry.imports) &&
      entry.imports.includes(swagger),
  ),
  'Swagger aparece como dependencia estática.',
);
log('Swagger se carga mediante un fragmento dinámico.');

for (const file of readdirSync('build/client', {
  recursive: true,
  encoding: 'utf8',
})) {
  if (!/\.(?:js|css|html|map)$/.test(file)) continue;
  const contents = readFileSync(`build/client/${file}`, 'utf8');
  assert.ok(
    !contents.includes('private-upstream.invalid'),
    'Se filtró configuración privada al navegador.',
  );
}

const staticFiles = new Set<string>();
const visited = new Set<string>();
function visit(key: string): void {
  if (visited.has(key)) return;
  visited.add(key);
  const entry = manifest[key];
  assert.ok(
    isRecord(entry) && typeof entry.file === 'string',
    'Entrada inválida del manifiesto.',
  );
  if (entry.file.endsWith('.js')) staticFiles.add(entry.file);
  const imports: unknown = entry.imports;
  if (!Array.isArray(imports)) return;
  for (const dependency of imports) {
    assert.ok(
      typeof dependency === 'string',
      'Import inválido del manifiesto.',
    );
    visit(dependency);
  }
}
for (const [key, entry] of Object.entries(manifest)) {
  if (isRecord(entry) && entry.isEntry === true) visit(key);
}
assert.ok(staticFiles.size > 0, 'Faltan entradas estáticas del cliente.');
let bytes = 0;
for (const file of staticFiles) {
  bytes += gzipSync(readFileSync(`build/client/${file}`), {
    level: 9,
  }).byteLength;
}
const budget = 120 * 1024;
assert.ok(
  bytes <= budget,
  `El JavaScript estático ocupa ${bytes} bytes gzip, presupuesto ${budget}.`,
);
log(`JavaScript estático: ${bytes} de ${budget} bytes gzip.`);
