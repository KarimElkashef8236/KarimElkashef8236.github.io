import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { designCss, designValueProblems } from '../../tooling/design-values.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const stylesDir = join(root, 'src', 'views', 'styles');
const read = (name: string): string => readFileSync(join(stylesDir, name), 'utf8');
const cssFiles = readdirSync(stylesDir).filter((name) => name.endsWith('.css'));

const RAW_COLOR = /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;

describe('design values', () => {
  it('tokens.css is exactly what tokens.json generates', async () => {
    expect(await designCss(JSON.parse(read('tokens.json')) as unknown)).toBe(read('tokens.css'));
  });

  it('tokens.json holds only names, $type, $value and $description', () => {
    expect(designValueProblems(JSON.parse(read('tokens.json')) as unknown)).toEqual([]);
  });

  it('light colors go on :root and dark ones into the dark scheme block', async () => {
    const css = await designCss({
      color: { $type: 'color', light: { text: { $value: '#000' } }, dark: { text: { $value: '#fff' } } },
      space: { $type: 'dimension', page: { $value: '1rem' } },
      font: { family: { $type: 'fontFamily', $value: ['system-ui', 'Segoe UI', 'sans-serif'] } },
    });
    expect(css).toContain(':root {\n  color-scheme: light dark;\n  --color-text: #000;');
    expect(css).toContain('--space-page: 1rem;');
    expect(css).toContain("--font-family: system-ui, 'Segoe UI', sans-serif;");
    expect(css).toContain('@media (prefers-color-scheme: dark) {\n  :root {\n    --color-text: #fff;');
  });

  it('rejects unknown $ keys and values that could break out of a declaration', () => {
    expect(designValueProblems({ a: { $value: '1px', $extensions: {} } })).not.toEqual([]);
    expect(designValueProblems({ a: { $value: '1px; } body { color: red' } })).not.toEqual([]);
    expect(designValueProblems({ a: { $value: 'url(https://example.com/x)' } })).not.toEqual([]);
  });
});

describe('stylesheets', () => {
  it('only tokens.css holds raw colors', () => {
    for (const name of cssFiles.filter((file) => file !== 'tokens.css')) {
      expect(read(name), name).not.toMatch(RAW_COLOR);
    }
    expect(read('tokens.css')).toMatch(RAW_COLOR);
  });

  it('no remote imports or urls', () => {
    for (const name of cssFiles) {
      const css = read(name);
      expect(css, name).not.toMatch(/url\(\s*['"]?\s*(https?:|\/\/|data:)/i);
      for (const match of css.matchAll(/@import\s+([^;]+);/g)) {
        expect(match[1], name).toMatch(/^'\.\/[a-z-]+\.css'$/);
      }
    }
  });
});
