import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cruise, type ICruiseResult } from 'dependency-cruiser';
import extractDepcruiseOptions from 'dependency-cruiser/config-utl/extract-depcruise-options';
import extractTSConfig from 'dependency-cruiser/config-utl/extract-ts-config';
import { describe, expect, it } from 'vitest';

// Each rule in .dependency-cruiser.cjs has a tiny src tree under
// tooling/lint-fixtures/boundaries/<rule name> that breaks that rule and nothing else.

const root = fileURLToPath(new URL('../../', import.meta.url));
const fixtures = join(root, 'tooling', 'lint-fixtures', 'boundaries');
const options = await extractDepcruiseOptions(join(root, '.dependency-cruiser.cjs'));
const tsConfig = extractTSConfig(join(root, 'tsconfig.node.json'));
const ruleNames = (options.ruleSet?.forbidden ?? []).map((rule) => rule.name ?? '(unnamed)');

async function violations(fixture: string): Promise<string[]> {
  const result = await cruise(['src'], { ...options, baseDir: join(fixtures, fixture) }, {}, { tsConfig });
  const output = result.output as ICruiseResult;
  return output.summary.violations.map((v) => v.rule.name).sort();
}

describe('layer boundaries', () => {
  const folders = readdirSync(fixtures)
    .filter((name) => name !== 'clean')
    .sort();

  it('every rule has a fixture and every fixture has a rule', () => {
    expect(folders).toEqual([...ruleNames].sort());
  });

  it('the clean tree breaks nothing', async () => {
    expect(await violations('clean')).toEqual([]);
  });

  it.each(folders)('%s trips its own rule and nothing else', async (rule) => {
    // exactly once: depcruise reports a cycle once, not once per edge
    expect(await violations(rule)).toEqual([rule]);
  });
});
