import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// Each probe under tooling/lint-fixtures/lint marks the lines that must raise a rule with
// "// lint: rule-a, rule-b x2". The probes sit under the same config blocks as src/<layer>.

const root = fileURLToPath(new URL('../../', import.meta.url));
const probeRoot = join(root, 'tooling', 'lint-fixtures', 'lint');
// one probe per layer, plus the page shell, the only view allowed a <script>
const PROBES = [
  'controllers/client/probe.ts',
  'controllers/site/probe.ts',
  'models/probe.ts',
  'platform/probe.ts',
  'views/document.tsx',
  'views/probe.tsx',
];

function probeFiles(): string[] {
  const found: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/^(probe|document)\.tsx?$/.test(name))
        found.push(relative(probeRoot, path).split(sep).join('/'));
    }
  };
  walk(probeRoot);
  return found.sort();
}

function markedRules(text: string): string[] {
  const out: string[] = [];
  text.split('\n').forEach((line, index) => {
    const marker = /\/\/ lint: (.+)$/.exec(line)?.[1];
    if (!marker) return;
    for (const part of marker.split(',')) {
      const [rule = '', times = '1'] = part.trim().split(' x');
      for (let n = 0; n < Number(times); n++) out.push(`${index + 1}: ${rule}`);
    }
  });
  return out.sort();
}

const eslint = new ESLint({ cwd: root, ignore: false });

describe('lint rules per layer', () => {
  it('there is one probe per layer and one for the page shell', () => {
    expect(probeFiles()).toEqual(PROBES);
  });

  it.each(probeFiles())('%s raises exactly the marked rules', { timeout: 60_000 }, async (probe) => {
    const file = join(probeRoot, probe);
    const [result] = await eslint.lintFiles([file]);
    const raised = (result?.messages ?? []).map((m) => `${m.line}: ${m.ruleId ?? m.message}`).sort();
    expect(raised).toEqual(markedRules(readFileSync(file, 'utf8')));
  });

  it('every ban explains itself and names its ADR', { timeout: 60_000 }, async () => {
    const results = await eslint.lintFiles(probeFiles().map((probe) => join(probeRoot, probe)));
    const own = results
      .flatMap((r) => r.messages)
      .filter((m) => /^no-restricted-(syntax|globals|imports)$/.test(m.ruleId ?? ''));
    expect(own.length).toBeGreaterThan(0);
    for (const message of own) {
      expect(message.message).toMatch(/See docs\/adr\/000[36]\.$/);
    }
  });
});
