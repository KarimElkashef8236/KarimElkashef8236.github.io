import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  REVIEWED_WORKSPACE_TEXT,
  auditIgnoreProblems,
  lockfileProblems,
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

// a lockfile in pnpm's v9 shape holding just the accepted path: lighthouse > puppeteer-core >
// chromium-bidi > zod 3
const lock = (extraSnapshots = '', extraImporters = ''): string => `lockfileVersion: '9.0'

importers:

  .:
    devDependencies:
      lighthouse:
        specifier: 13.5.0
        version: 13.5.0${extraImporters}

packages:

  zod@3.25.76:
    resolution: {integrity: sha512-x}

snapshots:

  chromium-bidi@17.0.2(devtools-protocol@0.0.1):
    dependencies:
      zod: 3.25.76

  lighthouse@13.5.0:
    dependencies:
      puppeteer-core: 25.12.0

  puppeteer-core@25.12.0:
    dependencies:
      chromium-bidi: 17.0.2(devtools-protocol@0.0.1)

  zod@3.25.76: {}
${extraSnapshots}`;

describe('the accepted zod advisory stays on its one reviewed path', () => {
  it('the real lockfile keeps it there', () => {
    expect(lockfileProblems(read('pnpm-lock.yaml'))).toEqual([]);
  });

  it('the real lockfile is actually read (one injected dependent is caught)', () => {
    const real = read('pnpm-lock.yaml');
    const zod = /^ {2}(zod@3\.[0-9.]+):/m.exec(real)?.[1] ?? '';
    expect(zod).not.toBe('');
    const injected = `${real.trimEnd()}\n\n  injected@1.0.0:\n    dependencies:\n      zod: ${zod.slice(4)}\n`;
    expect(lockfileProblems(injected).join('\n')).toContain('injected@1.0.0');
  });

  it('the reviewed path on its own passes', () => {
    expect(lockfileProblems(lock())).toEqual([]);
  });

  it('another package depending on an old zod fails', () => {
    const extra = '\n  some-lib@1.0.0:\n    dependencies:\n      zod: 3.25.76\n';
    expect(lockfileProblems(lock(extra)).join('\n')).toContain('some-lib@1.0.0');
  });

  it('chromium-bidi reached some other way fails', () => {
    const extra =
      '\n  other-tool@2.0.0:\n    dependencies:\n      chromium-bidi: 17.0.2(devtools-protocol@0.0.1)\n';
    expect(lockfileProblems(lock(extra)).join('\n')).toContain('other-tool@2.0.0');
  });

  it('puppeteer-core reached other than through lighthouse fails', () => {
    const extra = '\n  scraper@1.0.0:\n    dependencies:\n      puppeteer-core: 25.12.0\n';
    expect(lockfileProblems(lock(extra)).join('\n')).toContain('scraper@1.0.0');
  });

  it('a direct dependency on chromium-bidi fails', () => {
    const importer =
      '\n      chromium-bidi:\n        specifier: 17.0.2\n        version: 17.0.2(devtools-protocol@0.0.1)';
    expect(lockfileProblems(lock('', importer)).join('\n')).toContain('the project itself');
  });

  it('an old zod reached through an npm alias fails', () => {
    const extra = '\n  some-lib@1.0.0:\n    dependencies:\n      my-zod: zod@3.25.76\n';
    expect(lockfileProblems(lock(extra)).join('\n')).toContain('some-lib@1.0.0');
  });

  it('chromium-bidi reached through an npm alias fails', () => {
    const extra =
      '\n  other-tool@2.0.0:\n    dependencies:\n      bidi: chromium-bidi@17.0.2(devtools-protocol@0.0.1)\n';
    expect(lockfileProblems(lock(extra)).join('\n')).toContain('other-tool@2.0.0');
  });

  it('a direct dependency on zod under an alias fails', () => {
    const importer = '\n      my-zod:\n        specifier: npm:zod@3.25.76\n        version: zod@3.25.76';
    expect(lockfileProblems(lock('', importer)).join('\n')).toContain('the project itself depends on zod');
  });

  it('a zod at 4.6.6 or later may come from anywhere', () => {
    const extra = '\n  zod@4.6.7: {}\n\n  some-lib@1.0.0:\n    dependencies:\n      zod: 4.6.7\n';
    expect(lockfileProblems(lock(extra))).toEqual([]);
  });

  it('the advisory ignore without the override fails', () => {
    const withoutOverride = REVIEWED_WORKSPACE_TEXT.replace(/\n# Lighthouse stays[\s\S]*$/, '\n');
    expect(auditIgnoreProblems(withoutOverride).join('\n')).toContain('override');
    expect(auditIgnoreProblems(REVIEWED_WORKSPACE_TEXT)).toEqual([]);
  });
});
