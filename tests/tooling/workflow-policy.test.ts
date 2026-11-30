import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkWorkflow } from '../../tooling/workflow-policy.ts';

const SHA = 'a'.repeat(40);
const IMAGE = `mcr.microsoft.com/playwright:v1.64.1-noble@sha256:${'b'.repeat(64)}`;
const EXPR = (inner: string): string => ['$', '{{ ', inner, ' }}'].join('');

const setup = (extra = ''): string => `      - uses: actions/checkout@${SHA} # v7.0.1
        with:
          persist-credentials: false${extra}
      - uses: pnpm/action-setup@${SHA} # v6.1.1
      - uses: actions/setup-node@${SHA} # v7.1.0
        with:
          node-version-file: .node-version
          package-manager-cache: false
      - run: pnpm install --frozen-lockfile --ignore-scripts
      - run: pnpm build`;

const digestCheck = `      - run: node tooling/dist-digest.ts dist --expect
        env:
          EXPECTED_DIST_DIGEST: ${EXPR('needs.build.outputs.dist-digest')}`;

const container = `    container:
      image: ${IMAGE}
      options: --user 1001 --init --ipc=host`;

const CLEAN = `name: ci

on:
  push:
    branches: [main, 'm[0-9]*-*']
  pull_request:
    branches: [main]
  workflow_dispatch:

permissions: {}

concurrency:
  group: ci-${EXPR('github.ref')}
  cancel-in-progress: ${EXPR("github.ref != 'refs/heads/main'")}

jobs:
  build:
    runs-on: ubuntu-24.04
    timeout-minutes: 15
    permissions:
      contents: read
${container}
    outputs:
      dist-digest: ${EXPR('steps.digest.outputs.dist-digest')}
    steps:
${setup()}
      - run: pnpm verify:build
      - id: digest
        run: node tooling/dist-digest.ts dist --github-output
      - if: github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')
        uses: actions/upload-pages-artifact@${SHA} # v5.0.0
        with:
          path: dist
          retention-days: 1

  e2e:
    needs: build
    runs-on: ubuntu-24.04
    timeout-minutes: 20
    permissions:
      contents: read
${container}
    steps:
${setup()}
${digestCheck}
      - run: pnpm e2e:ci
      - if: always()
        uses: actions/upload-artifact@${SHA} # v7.0.2
        with:
          name: playwright-report
          path: playwright-report
          retention-days: 7
          if-no-files-found: error

  lighthouse:
    needs: build
    runs-on: ubuntu-24.04
    timeout-minutes: 15
    permissions:
      contents: read
${container}
    steps:
${setup()}
${digestCheck}
      - run: pnpm lighthouse

  secrets:
    needs: build
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    permissions:
      contents: read
    steps:
${setup('\n          fetch-depth: 0')}
${digestCheck}
      - run: pnpm secrets
      - run: node tooling/leak-check.ts --history

  deploy:
    if: github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')
    needs: [build, e2e, lighthouse, secrets]
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    permissions:
      pages: write
      id-token: write
    environment:
      name: github-pages
      url: ${EXPR('steps.deployment.outputs.page_url')}
    concurrency:
      group: pages
      cancel-in-progress: false
    steps:
      - id: deployment
        uses: actions/deploy-pages@${SHA} # v5.0.1
`;

const problems = (text: string): string => checkWorkflow(text, 'ci.yml').join('\n');
const swap = (from: string, to: string): string => {
  expect(CLEAN).toContain(from);
  return CLEAN.replace(from, to);
};

describe('workflow policy', () => {
  it('a clean workflow passes', () => {
    expect(checkWorkflow(CLEAN, 'ci.yml')).toEqual([]);
  });

  it('quoted keys are read like plain ones', () => {
    // a correct workflow with its keys quoted must still pass; read literally, it would have no
    // triggers and no top-level permissions
    const quoted = CLEAN.replace('\non:\n', '\n"on":\n').replace('permissions: {}', "'permissions': {}");
    expect(checkWorkflow(quoted, 'ci.yml')).toEqual([]);
    const banned = quoted.replace('  workflow_dispatch:', `  workflow_dispatch:\n  "pull_request_target":`);
    expect(problems(banned)).toContain('pull_request_target');
  });

  it('a workflow without triggers or jobs fails', () => {
    expect(problems(CLEAN.replace(/^on:\n(?: {2}.*\n)+/m, ''))).toContain('no triggers');
    expect(problems(CLEAN.slice(0, CLEAN.indexOf('jobs:')))).toContain('no jobs');
  });

  it('a service container without a digest fails like a job container', () => {
    const withService = CLEAN.replace(
      '    outputs:',
      '    services:\n      cache:\n        image: redis:7\n    outputs:',
    );
    expect(problems(withService)).toContain('digest');
  });

  it.each([
    [
      'an action pinned to a tag',
      () => swap(`actions/checkout@${SHA} # v7.0.1`, 'actions/checkout@v7'),
      'pinned',
    ],
    [
      'a pinned action without its version comment',
      () => swap(`pnpm/action-setup@${SHA} # v6.1.1`, `pnpm/action-setup@${SHA}`),
      'pinned',
    ],
    [
      'a container image without a digest',
      () => CLEAN.replaceAll(IMAGE, 'mcr.microsoft.com/playwright:v1.64.1-noble'),
      'digest',
    ],
    [
      'top-level permissions other than {}',
      () => swap('permissions: {}', 'permissions: read-all'),
      'top-level permissions',
    ],
    [
      'a job without permissions',
      () => swap('    permissions:\n      contents: read\n    steps:', '    steps:'),
      'permissions',
    ],
    [
      'a job with more permissions than reviewed',
      () =>
        swap(
          '    permissions:\n      contents: read\n    steps:',
          '    permissions:\n      contents: write\n    steps:',
        ),
      'permissions',
    ],
    [
      'write-all on a job',
      () =>
        swap('    permissions:\n      contents: read\n    steps:', '    permissions: write-all\n    steps:'),
      'permissions',
    ],
    [
      'checkout that keeps credentials',
      () =>
        swap(
          'persist-credentials: false\n      - uses: pnpm',
          'persist-credentials: true\n      - uses: pnpm',
        ),
      'persist-credentials',
    ],
    [
      'a pull_request_target trigger',
      () => swap('  workflow_dispatch:', '  workflow_dispatch:\n  pull_request_target:'),
      'trigger',
    ],
    [
      'a workflow_run trigger',
      () => swap('  workflow_dispatch:', '  workflow_dispatch:\n  workflow_run:\n    workflows: [x]'),
      'trigger',
    ],
    [
      'an issue_comment trigger',
      () => swap('  workflow_dispatch:', '  workflow_dispatch:\n  issue_comment:'),
      'trigger',
    ],
    [
      'an expression inside run',
      () => swap('      - run: pnpm e2e:ci', `      - run: echo ${EXPR('github.ref')}`),
      'expression',
    ],
    [
      'an expression inside a multi-line run',
      () =>
        swap(
          '      - run: pnpm e2e:ci',
          `      - run: |\n          pnpm e2e:ci\n          echo ${EXPR('github.head_ref')}`,
        ),
      'expression',
    ],
    [
      'install without a frozen lockfile',
      () =>
        CLEAN.replaceAll('pnpm install --frozen-lockfile --ignore-scripts', 'pnpm install --ignore-scripts'),
      'frozen-lockfile',
    ],
    [
      'install that runs scripts',
      () =>
        CLEAN.replaceAll('pnpm install --frozen-lockfile --ignore-scripts', 'pnpm install --frozen-lockfile'),
      'ignore-scripts',
    ],
    [
      'actions/cache',
      () =>
        swap(
          '      - run: pnpm lighthouse',
          `      - uses: actions/cache@${SHA} # v5.0.0\n      - run: pnpm lighthouse`,
        ),
      'cache',
    ],
    [
      'a cache key on setup-node',
      () =>
        swap(
          '          package-manager-cache: false\n      - run: pnpm install --frozen-lockfile --ignore-scripts\n      - run: pnpm build\n      - run: pnpm verify:build',
          '          package-manager-cache: false\n          cache: pnpm\n      - run: pnpm install --frozen-lockfile --ignore-scripts\n      - run: pnpm build\n      - run: pnpm verify:build',
        ),
      'cache',
    ],
    [
      'setup-node without package-manager-cache: false',
      () =>
        swap(
          '          package-manager-cache: false\n      - run: pnpm install --frozen-lockfile --ignore-scripts\n      - run: pnpm build\n      - run: pnpm verify:build',
          '      - run: pnpm install --frozen-lockfile --ignore-scripts\n      - run: pnpm build\n      - run: pnpm verify:build',
        ),
      'package-manager-cache',
    ],
    [
      'a secret',
      () =>
        swap(
          '      - run: pnpm lighthouse',
          `      - run: pnpm lighthouse\n        env:\n          KEY: ${EXPR('secrets.KEY')}`,
        ),
      'secret',
    ],
    [
      'the workflow token',
      () =>
        swap(
          '      - run: pnpm lighthouse',
          `      - run: pnpm lighthouse\n        env:\n          TOKEN: ${EXPR('github.token')}`,
        ),
      'token',
    ],
    [
      'an artifact that keeps too long',
      () => swap('          retention-days: 7', '          retention-days: 30'),
      'retention',
    ],
    [
      'an artifact without retention',
      () =>
        swap(
          '          path: playwright-report\n          retention-days: 7',
          '          path: playwright-report',
        ),
      'retention',
    ],
    [
      'an artifact of an unexpected folder',
      () => swap('          path: playwright-report', '          path: .'),
      'path',
    ],
    [
      'a report upload that may silently be empty',
      () => swap('          if-no-files-found: error\n', ''),
      'if-no-files-found',
    ],
    [
      'an artifact of a dot folder, which upload-artifact would silently skip',
      () => swap('          path: playwright-report', '          path: .lighthouseci'),
      'path',
    ],
    [
      'an artifact with hidden files',
      () =>
        swap(
          '          retention-days: 7',
          '          retention-days: 7\n          include-hidden-files: true',
        ),
      'hidden',
    ],
    [
      'an artifact with hidden files, quoted',
      () =>
        swap(
          '          retention-days: 7',
          "          retention-days: 7\n          include-hidden-files: 'true'",
        ),
      'hidden',
    ],
    [
      'an artifact with hidden files, capitalised',
      () =>
        swap(
          '          retention-days: 7',
          '          retention-days: 7\n          include-hidden-files: True',
        ),
      'hidden',
    ],
    [
      'a flow-style mapping',
      () =>
        swap(
          '    permissions:\n      contents: read\n    steps:',
          '    permissions: { contents: write }\n    steps:',
        ),
      'flow-style',
    ],
    [
      'a flow-style list other than the reviewed ones',
      () => swap('    branches: [main]', '    branches: [main, dev]'),
      'flow-style',
    ],
    [
      'an anchor and an alias',
      () =>
        swap(
          '      - run: pnpm e2e:ci',
          '      - run: pnpm e2e:ci\n        env: &shared\n          A: b\n      - run: pnpm lighthouse\n        env: *shared',
        ),
      'anchor',
    ],
    [
      'a flow-style step with uses',
      () => swap(`      - uses: pnpm/action-setup@${SHA} # v6.1.1`, '      - { uses: someone/tool@main }'),
      'flow-style',
    ],
    [
      'a flow-style step with run',
      () => swap('      - run: pnpm e2e:ci', '      - { run: "pnpm e2e:ci" }'),
      'flow-style',
    ],
    [
      'an anchor on a run block',
      () => swap('      - run: pnpm e2e:ci', '      - run: &x |\n          pnpm e2e:ci'),
      'anchor',
    ],
    [
      'a tag on a run block',
      () => swap('      - run: pnpm e2e:ci', '      - run: !!str |\n          pnpm e2e:ci'),
      'tag',
    ],
    [
      'a complex key',
      () => swap('      - run: pnpm e2e:ci', '      - run: pnpm e2e:ci\n        ? weird\n        : value'),
      'complex',
    ],
    [
      'a merge key',
      () => swap('      - run: pnpm e2e:ci', '      - run: pnpm e2e:ci\n        env:\n          <<: {}'),
      'merge key',
    ],
    [
      'a privileged service container',
      () =>
        CLEAN.replace(
          '    outputs:',
          `    services:\n      cache:\n        image: ${IMAGE}\n        options: --user 1001 --privileged\n    outputs:`,
        ),
      'privileged',
    ],
    [
      'a service container running as root',
      () =>
        CLEAN.replace('    outputs:', `    services:\n      cache:\n        image: ${IMAGE}\n    outputs:`),
      '--user 1001',
    ],
    [
      'a privileged container',
      () => CLEAN.replace('--user 1001 --init --ipc=host', '--user 1001 --init --ipc=host --privileged'),
      'privileged',
    ],
    [
      'a container running as root',
      () => CLEAN.replace('--user 1001 --init --ipc=host', '--init --ipc=host'),
      '--user 1001',
    ],
    [
      'printing the environment',
      () => swap('      - run: pnpm e2e:ci', '      - run: printenv'),
      'environment',
    ],
    [
      'shell tracing',
      () => swap('      - run: pnpm e2e:ci', '      - run: |\n          set -x\n          pnpm e2e:ci'),
      'environment',
    ],
    [
      'deploy-pages outside the deploy job',
      () => swap('      - run: pnpm lighthouse', `      - uses: actions/deploy-pages@${SHA} # v5.0.1`),
      'deploy',
    ],
    [
      'a deploy that runs on any branch',
      () =>
        swap(
          "  deploy:\n    if: github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')",
          "  deploy:\n    if: github.event_name == 'push'",
        ),
      'deploy',
    ],
    [
      'a deploy that skips a check',
      () => swap('needs: [build, e2e, lighthouse, secrets]', 'needs: [build, e2e]'),
      'deploy',
    ],
    [
      'a deploy condition loosened with or',
      () =>
        swap(
          "  deploy:\n    if: github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')",
          "  deploy:\n    if: github.ref == 'refs/heads/main' || github.event_name == 'push' || github.event_name == 'workflow_dispatch'",
        ),
      'deploy',
    ],
    [
      'a Pages artifact uploaded from any branch',
      () =>
        swap(
          "      - if: github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')\n        uses: actions/upload-pages-artifact",
          '      - if: always()\n        uses: actions/upload-pages-artifact',
        ),
      'Pages artifact',
    ],
    [
      'a deploy outside the Pages environment',
      () => swap('      name: github-pages', '      name: production'),
      'environment',
    ],
    [
      'a job that skips the dist digest',
      () => swap(`${digestCheck}\n      - run: pnpm lighthouse`, '      - run: pnpm lighthouse'),
      'digest',
    ],
    [
      'a local-only skip in CI',
      () =>
        swap(
          '      - run: pnpm e2e:ci',
          '      - run: pnpm e2e:ci\n        env:\n          E2E_SKIP: firefox',
        ),
      'E2E_SKIP',
    ],
    [
      'a job without a timeout',
      () =>
        swap(
          '    timeout-minutes: 15\n    permissions:\n      contents: read\n    container:\n      image: ' +
            IMAGE +
            '\n      options: --user 1001 --init --ipc=host\n    outputs:',
          '    permissions:\n      contents: read\n    container:\n      image: ' +
            IMAGE +
            '\n      options: --user 1001 --init --ipc=host\n    outputs:',
        ),
      'timeout',
    ],
  ])('%s fails', (_name, mutate, problem) => {
    expect(problems(mutate())).toContain(problem);
  });

  it('every real workflow passes', () => {
    const dir = fileURLToPath(new URL('../../.github/workflows/', import.meta.url));
    const files = existsSync(dir) ? readdirSync(dir).filter((name) => /\.ya?ml$/.test(name)) : [];
    expect(files.length).toBeGreaterThan(0);
    for (const name of files) {
      expect(checkWorkflow(readFileSync(join(dir, name), 'utf8'), name), name).toEqual([]);
    }
  });
});
