import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  REVIEWED_WORKSPACE_TEXT,
  lifecycleScripts,
  nodePinProblems,
  workspaceProblems,
} from '../../tooling/pnpm-policy.ts';

const read = (path: string): string => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

interface PackageJson {
  readonly packageManager: string;
  readonly engines: { readonly node: string };
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
}

const pkg = JSON.parse(read('package.json')) as PackageJson;
const nodeVersion = read('.node-version').trim();

describe('pnpm install settings', () => {
  it('the workspace file is exactly the reviewed text', () => {
    expect(workspaceProblems(read('pnpm-workspace.yaml'))).toEqual([]);
  });

  const weakened: readonly (readonly [string, (text: string) => string])[] = [
    ['a typo in a key', (t) => t.replace('strictDepBuilds:', 'strictDepBuild:')],
    ['a one day release age', (t) => t.replace('minimumReleaseAge: 10080', 'minimumReleaseAge: 1440')],
    ['an allowed build', (t) => `${t}allowBuilds:\n  some-native-thing: true\n`],
    ['a release age exception', (t) => `${t}minimumReleaseAgeExclude:\n  - some-package\n`],
    ['no trust policy', (t) => t.replace('trustPolicy: no-downgrade\n', '')],
    [
      'strict release age off',
      (t) => t.replace('minimumReleaseAgeStrict: true', 'minimumReleaseAgeStrict: false'),
    ],
    [
      'packages without publish times let through',
      (t) =>
        t.replace('minimumReleaseAgeIgnoreMissingTime: false', 'minimumReleaseAgeIgnoreMissingTime: true'),
    ],
    ['a looser audit level', (t) => t.replace('level: low', 'level: high')],
  ];

  it.each(weakened)('a weakened file fails: %s', (_name, weaken) => {
    const text = weaken(REVIEWED_WORKSPACE_TEXT);
    expect(text).not.toBe(REVIEWED_WORKSPACE_TEXT);
    expect(workspaceProblems(text)).not.toEqual([]);
  });

  it('a problem names the line that changed', () => {
    const text = REVIEWED_WORKSPACE_TEXT.replace('engineStrict: true', 'engineStrict: false');
    const line = REVIEWED_WORKSPACE_TEXT.split('\n').indexOf('engineStrict: true') + 1;
    expect(workspaceProblems(text).join('\n')).toContain(`line ${line}`);
  });
});

describe('toolchain pins', () => {
  it('.node-version agrees with engines', () => {
    expect(nodePinProblems(nodeVersion, pkg.engines.node)).toEqual([]);
  });

  it('a node version outside engines is caught', () => {
    expect(nodePinProblems('26.13.0', '>=26.13.0 <27')).toEqual([]);
    expect(nodePinProblems('26.14.0', '>=26.13.0 <27')).not.toEqual([]);
    expect(nodePinProblems('26.13.0', '>=26.13.0 <28')).not.toEqual([]);
    expect(nodePinProblems('26.13.0', '^26.13.0')).not.toEqual([]);
    expect(nodePinProblems('v26.13.0', '>=26.13.0 <27')).not.toEqual([]);
  });

  it('the running node is the pinned one', () => {
    expect(process.version).toBe(`v${nodeVersion}`);
  });

  it('pnpm is pinned to an exact version', () => {
    expect(pkg.packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+$/);
  });

  it('every dependency is an exact version', () => {
    const all = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(Object.keys(all).length).toBeGreaterThan(0);
    for (const [name, version] of Object.entries(all)) {
      expect(version, name).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });
});

describe('lifecycle scripts', () => {
  it('package.json has none', () => {
    expect(lifecycleScripts(pkg)).toEqual([]);
  });

  it('finds them next to normal scripts', () => {
    expect(lifecycleScripts({ scripts: { test: 'vitest', postinstall: 'node x.js', prepare: 'y' } })).toEqual(
      ['postinstall', 'prepare'],
    );
  });

  it('copes with a package without scripts', () => {
    expect(lifecycleScripts({})).toEqual([]);
    expect(lifecycleScripts(null)).toEqual([]);
  });
});
