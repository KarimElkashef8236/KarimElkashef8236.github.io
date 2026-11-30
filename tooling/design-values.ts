// Design values (colors, type, spacing) live in src/views/styles/tokens.json as data, so the build
// can read them too, for contrast checks later. This writes the matching CSS custom properties to
// tokens.css, which is committed; tests/tooling/styles.test.ts fails if the two drift apart.
// Usage: node tooling/design-values.ts
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';

const SOURCE = fileURLToPath(new URL('../src/views/styles/tokens.json', import.meta.url));
const OUTPUT = fileURLToPath(new URL('../src/views/styles/tokens.css', import.meta.url));

const META_KEYS = new Set(['$type', '$value', '$description']);
const NAME = /^[a-z][a-z0-9-]*$/;
// a value lands inside a declaration, so it can't end it, open a block or pull a resource in
const SAFE_VALUE = /^[A-Za-z0-9 .,%#()+\-/*]+$/;

const isGroup = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function valueProblem(value: unknown): string | null {
  if (typeof value === 'number') return Number.isFinite(value) ? null : 'is not a finite number';
  if (Array.isArray(value)) {
    return value.every((item) => typeof item === 'string' && /^[A-Za-z0-9 -]+$/.test(item))
      ? null
      : 'must be a list of plain font names';
  }
  if (typeof value !== 'string') return 'must be a string, a number or a list of font names';
  if (!SAFE_VALUE.test(value) || /url\(/i.test(value)) return 'has characters a CSS value here can not hold';
  return null;
}

export function designValueProblems(json: unknown, path = 'tokens.json'): string[] {
  if (!isGroup(json)) return [`${path}: must be an object`];
  const problems: string[] = [];
  for (const [key, child] of Object.entries(json)) {
    const where = `${path}.${key}`;
    if (key.startsWith('$')) {
      if (!META_KEYS.has(key)) problems.push(`${where}: only $type, $value and $description are allowed`);
      if (key === '$value') {
        const problem = valueProblem(child);
        if (problem) problems.push(`${where}: ${problem}`);
      }
      continue;
    }
    if (!NAME.test(key)) problems.push(`${where}: names are lowercase words joined by hyphens`);
    problems.push(...designValueProblems(child, where));
  }
  return problems;
}

const cssValue = (value: unknown): string => {
  if (Array.isArray(value)) {
    return value.map((name) => (/\s/.test(String(name)) ? `'${String(name)}'` : String(name))).join(', ');
  }
  return String(value);
};

export async function designCss(json: unknown): Promise<string> {
  const problems = designValueProblems(json);
  if (problems.length > 0) throw new Error(problems.join('\n'));

  const light: string[] = [];
  const dark: string[] = [];
  const walk = (group: Readonly<Record<string, unknown>>, path: readonly string[]): void => {
    for (const [key, child] of Object.entries(group)) {
      if (key.startsWith('$') || !isGroup(child)) continue;
      const here = [...path, key];
      if (!('$value' in child)) {
        walk(child, here);
        continue;
      }
      // color.light.x and color.dark.x both become --color-x; dark goes in the dark scheme block
      const scheme = here[0] === 'color' ? here[1] : undefined;
      const name = scheme === 'light' || scheme === 'dark' ? ['color', ...here.slice(2)] : here;
      (scheme === 'dark' ? dark : light).push(`--${name.join('-')}: ${cssValue(child['$value'])};`);
    }
  };
  walk(json as Readonly<Record<string, unknown>>, []);

  const css = [
    '/* Generated from tokens.json by pnpm tokens. Edit the JSON, not this file. */',
    `:root { color-scheme: light dark; ${light.join(' ')} }`,
    dark.length > 0 ? `@media (prefers-color-scheme: dark) { :root { ${dark.join(' ')} } }` : '',
  ].join('\n');
  const config = (await prettier.resolveConfig(OUTPUT)) ?? {};
  return prettier.format(css, { ...config, parser: 'css' });
}

if (import.meta.main) {
  const json = JSON.parse(await readFile(SOURCE, 'utf8')) as unknown;
  await writeFile(OUTPUT, await designCss(json));
  console.log('Wrote src/views/styles/tokens.css');
}
