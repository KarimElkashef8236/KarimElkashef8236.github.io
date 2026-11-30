// pnpm install hardening: the workspace file must stay exactly as reviewed, the Node pin and
// engines must agree, and package.json may not carry install-time scripts.

// Changing this text is a reviewed change: edit it together with pnpm-workspace.yaml and
// say why in docs/deps.md.
export const REVIEWED_WORKSPACE_TEXT = [
  '# Install hardening. Any change here is a reviewed change, see docs/deps.md.',
  '',
  "# nothing runs at install time unless it's reviewed",
  'strictDepBuilds: true',
  'dangerouslyAllowAllBuilds: false',
  '',
  '# a version has to be a week old before it can land',
  'minimumReleaseAge: 10080',
  'minimumReleaseAgeStrict: true',
  'minimumReleaseAgeIgnoreMissingTime: false',
  '',
  '# where packages come from',
  'trustPolicy: no-downgrade',
  'blockExoticSubdeps: true',
  '',
  '# the toolchain has to match the pins',
  'engineStrict: true',
  'pmOnFail: error',
  'verifyDepsBeforeRun: error',
  '',
  '# exact versions only',
  "savePrefix: ''",
  '',
  'audit:',
  '  level: low',
  '  # one reviewed advisory, see the lighthouse review in docs/deps.md',
  '  ignore:',
  '    - GHSA-mrhx-c7xc-m3w5',
  '',
  '# Lighthouse stays on the last puppeteer-core whose chromium-bidi still ships with build',
  '# provenance; see the lighthouse review in docs/deps.md for when this comes out',
  'overrides:',
  "  'lighthouse>puppeteer-core': 25.12.0",
  '',
].join('\n');

export function workspaceProblems(text: string): string[] {
  if (text === REVIEWED_WORKSPACE_TEXT) return [];
  const expected = REVIEWED_WORKSPACE_TEXT.split('\n');
  const actual = text.split('\n');
  const problems: string[] = [];
  const lines = Math.max(expected.length, actual.length);
  for (let i = 0; i < lines; i++) {
    if (expected[i] !== actual[i]) {
      problems.push(
        `pnpm-workspace.yaml line ${i + 1}: expected ${show(expected[i])}, found ${show(actual[i])}`,
      );
    }
  }
  // same lines but different bytes, e.g. CRLF
  return problems.length > 0 ? problems : ['pnpm-workspace.yaml differs from the reviewed text'];
}

const show = (line: string | undefined): string => (line === undefined ? 'nothing' : JSON.stringify(line));

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

export function nodePinProblems(nodeVersion: string, engines: string): string[] {
  const version = SEMVER.exec(nodeVersion);
  if (!version) return [`.node-version should be a bare x.y.z version, found ${JSON.stringify(nodeVersion)}`];
  const range = /^>=(\d+\.\d+\.\d+) <(\d+)$/.exec(engines);
  if (!range) return [`engines.node should look like ">=x.y.z <major+1", found ${JSON.stringify(engines)}`];
  const problems: string[] = [];
  if (range[1] !== nodeVersion) {
    problems.push(`engines.node starts at ${range[1] ?? '?'} but .node-version is ${nodeVersion}`);
  }
  if (Number(range[2]) !== Number(version[1]) + 1) {
    problems.push(`engines.node should stop below ${Number(version[1]) + 1}, found <${range[2] ?? '?'}`);
  }
  return problems;
}

// scripts npm or pnpm run on their own during install, pack or publish
const LIFECYCLE = new Set([
  'preinstall',
  'install',
  'postinstall',
  'preprepare',
  'prepare',
  'postprepare',
  'prepublish',
  'prepublishOnly',
  'prepack',
  'postpack',
  'publish',
  'postpublish',
  'preuninstall',
  'uninstall',
  'postuninstall',
  'dependencies',
  'pnpm:devPreinstall',
]);

export function lifecycleScripts(pkg: unknown): string[] {
  if (typeof pkg !== 'object' || pkg === null || !('scripts' in pkg)) return [];
  const scripts = pkg.scripts;
  if (typeof scripts !== 'object' || scripts === null) return [];
  return Object.keys(scripts).filter((name) => LIFECYCLE.has(name));
}
