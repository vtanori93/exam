import { readdirSync, readFileSync } from 'node:fs';
import { log, error } from 'node:console';
import { parse } from 'svelte/compiler';
import ts from 'typescript';

const spanishWords = new Set([
  'agrega',
  'archivo',
  'buscar',
  'cliente',
  'clientes',
  'correo',
  'estado',
  'fecha',
  'nombre',
  'obtener',
  'rendimiento',
  'tabla',
  'usuario',
  'aplica',
  'autoriza',
  'comprueba',
  'conserva',
  'consulta',
  'cuenta',
  'ejecuta',
  'inicia',
  'muestra',
  'recupera',
  'registra',
  'solicitud',
  'utiliza',
  'valida',
  'verifica',
]);

function validate(file: string, source: string, start: number) {
  const syntax = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  let valid = true;
  function visit(node: ts.Node) {
    if (node.kind === ts.SyntaxKind.AnyKeyword) {
      const { line } = syntax.getLineAndCharacterOfPosition(
        node.getStart(syntax),
      );
      error(
        `${file}:${start + line}: usa un tipo concreto o valida el dato externo.`,
      );
      valid = false;
    }
    if (
      ts.isIdentifier(node) &&
      !(ts.isPropertyAssignment(node.parent) && node.parent.name === node) &&
      (!/^[A-Za-z_$][A-Za-z_$0-9]*$/.test(node.text) ||
        node.text
          .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
          .toLowerCase()
          .split(/[_$]/)
          .some((word) => spanishWords.has(word)))
    ) {
      const { line } = syntax.getLineAndCharacterOfPosition(
        node.getStart(syntax),
      );
      error(`${file}:${start + line}: usa un identificador en inglés.`);
      valid = false;
    }
    ts.forEachChild(node, visit);
  }
  visit(syntax);
  return valid;
}

const sourceFile = (file: string) => /\.(ts|svelte)$/.test(file);
const files = readdirSync('.', { encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts'))
  .concat(
    ['src', 'tests', 'tools'].flatMap((directory) =>
      readdirSync(directory, { recursive: true, encoding: 'utf8' })
        .filter(sourceFile)
        .map((file) => `${directory}/${file}`),
    ),
  );

let valid = true;
for (const file of files.sort()) {
  const source = readFileSync(file, 'utf8');
  if (!file.endsWith('.svelte')) {
    if (!validate(file, source, 1)) valid = false;
    continue;
  }
  const { instance, module } = parse(source, { modern: true });
  for (const part of [instance, module]) {
    if (!part) continue;
    const start = source.indexOf('>', part.start) + 1;
    const script = source.slice(
      start,
      source.lastIndexOf('</script', part.end),
    );
    if (!validate(file, script, source.slice(0, start).split('\n').length))
      valid = false;
  }
}
if (!valid) process.exitCode = 1;
else log('Convenciones de identificadores verificadas en TypeScript y Svelte.');
