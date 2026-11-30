import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { depsDocProblems, parseDepsDoc, pinsInWorkflow, type Pins } from '../../tooling/deps-doc.ts';
import { GITLEAKS_IMAGE } from '../../tooling/secrets.ts';

const read = (path: string): string => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

const realPins = (): Pins => {
  const pkg = JSON.parse(read('package.json')) as {
    packageManager: string;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const workflow = pinsInWorkflow(read('.github/workflows/ci.yml'));
  const [gitleaksName = '', gitleaksRef = ''] = GITLEAKS_IMAGE.split(/:(?=v)/);
  return {
    runtime: pkg.dependencies ?? {},
    dev: pkg.devDependencies ?? {},
    toolchain: { node: read('.node-version').trim(), pnpm: pkg.packageManager.replace(/^pnpm@/, '') },
    action: workflow.actions,
    image: { ...workflow.images, [gitleaksName]: gitleaksRef },
  };
};

const POINTS = ['What', 'Why', 'Optional', 'License', 'Security', 'Size', 'Alternatives'];
const entry = (heading: string, skip: string[] = []): string =>
  [`## ${heading}`, '', ...POINTS.filter((p) => !skip.includes(p)).map((p) => `- ${p}: something.`), ''].join(
    '\n',
  );

const fixturePins: Pins = {
  runtime: { 'tiny-lib': '1.2.3' },
  dev: { '@scope/tool': '4.5.6' },
  toolchain: { node: '26.0.0', pnpm: '11.0.0' },
};
const fixtureDoc = [
  '# Reviews',
  '',
  entry('node 26.0.0 (toolchain)'),
  entry('pnpm 11.0.0 (toolchain)'),
  entry('tiny-lib 1.2.3 (runtime)'),
  entry('@scope/tool 4.5.6 (dev)'),
].join('\n');

describe('docs/deps.md', () => {
  it('every direct dependency and the toolchain have a review at their exact version', () => {
    expect(depsDocProblems(realPins(), read('docs/deps.md'))).toEqual([]);
  });

  it('reads headings and their points', () => {
    const entries = parseDepsDoc(fixtureDoc);
    expect(entries.map((e) => `${e.name} ${e.version} ${e.kind}`)).toEqual([
      'node 26.0.0 toolchain',
      'pnpm 11.0.0 toolchain',
      'tiny-lib 1.2.3 runtime',
      '@scope/tool 4.5.6 dev',
    ]);
    expect(entries[2]?.points).toEqual(POINTS);
  });

  it('a clean fixture passes', () => {
    expect(depsDocProblems(fixturePins, fixtureDoc)).toEqual([]);
  });

  it('a dependency without a review is caught', () => {
    const pins = { ...fixturePins, dev: { ...fixturePins.dev, extra: '0.0.1' } };
    expect(depsDocProblems(pins, fixtureDoc).join('\n')).toContain('extra 0.0.1');
  });

  it('a review of another version is caught', () => {
    const doc = fixtureDoc.replace('tiny-lib 1.2.3', 'tiny-lib 1.2.2');
    expect(depsDocProblems(fixturePins, doc).join('\n')).toContain('tiny-lib 1.2.3');
  });

  it('a review under the wrong kind is caught', () => {
    const doc = fixtureDoc.replace('tiny-lib 1.2.3 (runtime)', 'tiny-lib 1.2.3 (dev)');
    expect(depsDocProblems(fixturePins, doc)).not.toEqual([]);
  });

  it('a review missing one of the seven points is caught', () => {
    const doc = fixtureDoc.replace(
      entry('tiny-lib 1.2.3 (runtime)'),
      entry('tiny-lib 1.2.3 (runtime)', ['Size']),
    );
    expect(depsDocProblems(fixturePins, doc).join('\n')).toContain('Size');
  });

  it('a review of something no longer used is caught', () => {
    const doc = `${fixtureDoc}\n${entry('old-thing 9.9.9 (dev)')}`;
    expect(depsDocProblems(fixturePins, doc).join('\n')).toContain('old-thing');
  });

  it('reads action SHAs and image digests from a workflow', () => {
    const sha = 'c'.repeat(40);
    const digest = 'd'.repeat(64);
    const workflow = [
      `      - uses: actions/checkout@${sha} # v7.0.1`,
      `      image: mcr.microsoft.com/playwright:v1.64.1-noble@sha256:${digest}`,
      `      - uses: actions/checkout@${sha} # v7.0.1`,
    ].join('\n');
    expect(pinsInWorkflow(workflow)).toEqual({
      actions: { 'actions/checkout': sha },
      images: { 'mcr.microsoft.com/playwright': `v1.64.1-noble@sha256:${digest}` },
    });
  });

  it('an action or image without a review is caught', () => {
    const pins = { ...fixturePins, action: { 'actions/checkout': 'e'.repeat(40) }, image: {} };
    expect(depsDocProblems(pins, fixtureDoc).join('\n')).toContain(
      `actions/checkout ${'e'.repeat(40)} (action)`,
    );
  });

  it('a toolchain review at the wrong version is caught', () => {
    const doc = fixtureDoc.replace('node 26.0.0', 'node 25.0.0');
    expect(depsDocProblems(fixturePins, doc).join('\n')).toContain('node 26.0.0');
  });
});
