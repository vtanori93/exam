import { argv } from 'node:process';
import { log } from 'node:console';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, normalize, relative } from 'node:path';
import { parse } from 'svelte/compiler';
import ts from 'typescript';

const root = argv[2] ?? 'src';

function svelteScripts(text: string): string[] {
  const { instance, module } = parse(text, { modern: true });
  return [instance, module].flatMap((part) =>
    part
      ? [
          text.slice(
            text.indexOf('>', part.start) + 1,
            text.lastIndexOf('</script', part.end),
          ),
        ]
      : [],
  );
}
const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter((path) => /\.(ts|svelte)$/.test(path) && !path.endsWith('.d.ts'))
  .map((path) => join(root, path));
const known = new Set(files);
const entries: [string, string | null, string][] = [];

for (const file of files.sort()) {
  const text = readFileSync(file, 'utf8');
  const scripts = file.endsWith('.svelte') ? svelteScripts(text) : [text];
  for (const script of scripts) {
    const { importedFiles, ambientExternalModules } = ts.preProcessFile(
      script,
      true,
      true,
    );
    if (ambientExternalModules?.length)
      throw new Error(`Módulo ambiental inesperado en ${file}.`);
    for (const { fileName: specifier } of importedFiles) {
      const target = specifier.startsWith('#lib/')
        ? join(root, specifier.slice(1))
        : specifier.startsWith('.')
          ? normalize(join(dirname(file), specifier))
          : null;
      const resolved =
        target &&
        [target, target + '.ts', join(target, 'index.ts')].find((item) =>
          known.has(item),
        );
      const fontAsset =
        target?.endsWith('.ttf?url') &&
        statSync(target.slice(0, -4), { throwIfNoEntry: false })?.isFile();
      if (
        target &&
        !resolved &&
        !fontAsset &&
        !specifier.endsWith('/$types') &&
        !specifier.endsWith('.css')
      ) {
        throw new Error(`Import local sin resolver en ${file}: ${specifier}`);
      }
      entries.push([
        relative(root, file),
        resolved ? relative(root, resolved) : null,
        specifier,
      ]);
    }
  }
}

log(
  JSON.stringify({ files: files.map((file) => relative(root, file)), entries }),
);
