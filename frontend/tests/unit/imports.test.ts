import { isRecord } from '../../src/lib/shared/problem';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('extracts type imports from Svelte and literal dynamic imports from TypeScript', () => {
  const root = mkdtempSync(join(tmpdir(), 'customers-imports-'));
  try {
    writeFileSync(
      join(root, 'Entry.svelte'),
      '<script lang="ts">import type { Contract } from "./contract";</script>',
    );
    writeFileSync(
      join(root, 'contract.ts'),
      'export interface Contract {}; void import("./Entry.svelte");',
    );
    const graph: unknown = JSON.parse(
      execFileSync(process.execPath, ['tools/imports.ts', root], {
        encoding: 'utf8',
      }),
    );
    if (!isRecord(graph)) throw new Error('Grafo inválido.');
    expect(graph.entries).toContainEqual([
      'Entry.svelte',
      'contract.ts',
      './contract',
    ]);
    expect(graph.entries).toContainEqual([
      'contract.ts',
      'Entry.svelte',
      './Entry.svelte',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
