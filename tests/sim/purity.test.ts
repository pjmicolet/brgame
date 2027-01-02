import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The sim must stay pure and deterministic. Two checks enforce it: src/sim/tsconfig.json hides DOM
 * and Node globals from the type checker, and this scan catches what plain ES still allows.
 */

const SIM_DIR = resolve(import.meta.dirname, '../../src/sim');

const BANNED = [
  /\bMath\s*\??\.\s*random\b/,
  // Indirect access to Math, which could hide random.
  /\bMath\s*(?:\?\.\s*)?\[/,
  /=\s*Math\s*[;,)]/,
  /\b(?:Date|Intl|performance|crypto|globalThis|eval|Function|require)\b/,
  // In quotes it is a kind of thing in a room, not the global.
  /(?<!['"])\bwindow\b(?!['"])/,
  /\b(?:document|navigator|localStorage|sessionStorage|process)\b/,
  /\b(?:setTimeout|setInterval|requestAnimationFrame|fetch)\b/,
];
// A hyphen comes before `from` only in names such as 'stole-from'.
const IMPORT = /(?:(?<!-)\bfrom|\bimport)\s*\(?\s*['"`]([^'"`]+)['"`]/g;

function violations(source: string, file = join(SIM_DIR, 'example.ts')): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
  const globals = BANNED.flatMap((rule) => rule.exec(code)?.[0] ?? []);
  const imports = [...code.matchAll(IMPORT)]
    .map((match) => match[1] ?? '')
    .filter((path) => !path.startsWith('.') || !resolve(dirname(file), path).startsWith(SIM_DIR + sep));
  return [...globals, ...imports];
}

describe('sim purity', () => {
  const files = readdirSync(SIM_DIR, { recursive: true, encoding: 'utf8' }).filter((file) =>
    /\.[cm]?[jt]sx?$/.test(file),
  );

  it('finds the sim sources', () => {
    expect(files).toContain('index.ts');
  });

  it.each(files)('%s has no banned globals or outside imports', (file) => {
    const path = join(SIM_DIR, file);
    expect(violations(readFileSync(path, 'utf8'), path)).toEqual([]);
  });

  it.each([
    'const x = Math.random();',
    'const { random } = Math;',
    'const x = Math["random"]();',
    'const t = Date.now();',
    'const t = new Date();',
    'document.title = "x";',
    'window.close();',
    "import * as Phaser from 'phaser';",
    "import 'phaser';",
    "const p = await import('phaser');",
    "import { x } from '../ui/main.ts';",
    "import{Game}from'phaser';",
    "export * from 'phaser';",
    "const kind = 'stole-from';\nimport { Game } from 'phaser';",
  ])('rejects: %s', (code) => {
    expect(violations(code)).not.toEqual([]);
  });

  it.each(["const exit = 'window';", "import { x } from './rng.ts';", 'const x = Math.floor(1.5);', '// not a Date', "const kinds = ['stole-from', 'shared-with'];"])(
    'allows: %s',
    (code) => {
      expect(violations(code)).toEqual([]);
    },
  );
});
