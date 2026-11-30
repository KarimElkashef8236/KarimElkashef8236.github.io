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

// The one accepted advisory (zod below 4.6.6, see docs/deps.md) is only acceptable on the path
// that was reviewed: lighthouse > puppeteer-core > chromium-bidi@17.0.2 > zod. These checks fail
// if the lockfile ever reaches it any other way.

const ADVISORY_ID = 'GHSA-mrhx-c7xc-m3w5';
const OVERRIDE_LINE = "'lighthouse>puppeteer-core': 25.12.0";
const FIXED_ZOD = [4, 6, 6];

interface LockGraph {
  // snapshot key (name@version plus any peer suffix) to the keys it depends on
  readonly deps: ReadonlyMap<string, readonly string[]>;
  // package names the project itself depends on
  readonly direct: ReadonlySet<string>;
}

const unquote = (text: string): string => text.trim().replace(/^'(.*)'$/, '$1');
const nameOf = (key: string): string => key.slice(0, key.indexOf('@', 1));
const versionOf = (key: string): string => key.slice(key.indexOf('@', 1) + 1).replace(/\(.*$/, '');
// An npm alias ("my-zod: zod@3.25.76") names the real package in its value. A plain version
// starts with a digit, and any @ in it sits inside a peer suffix in parentheses.
const isAliased = (value: string): boolean => /^[^\d(][^(]*@/.test(value);
const target = (name: string, value: string): string => (isAliased(value) ? value : `${name}@${value}`);

function readLock(text: string): LockGraph {
  const deps = new Map<string, string[]>();
  const direct = new Set<string>();
  let section = '';
  let current: string | undefined;
  let inDeps = false;
  for (const line of text.split('\n')) {
    if (/^\S/.test(line)) {
      section = line.replace(/:.*$/, '');
      current = undefined;
      continue;
    }
    if (section === 'importers') {
      const name = /^ {6}('?[^':]+'?):\s*$/.exec(line)?.[1];
      if (name) direct.add(unquote(name));
      // the version line under a direct dependency names the real package when it's an alias
      const version = /^ {8}version:\s*(\S+)\s*$/.exec(line)?.[1];
      if (version && isAliased(unquote(version))) direct.add(nameOf(unquote(version)));
    } else if (section === 'snapshots') {
      const key = /^ {2}(?! )(.+?):\s*(\{\})?\s*$/.exec(line)?.[1];
      if (key) {
        current = unquote(key);
        deps.set(current, []);
        inDeps = false;
        continue;
      }
      if (/^ {4}(dependencies|optionalDependencies):\s*$/.test(line)) inDeps = true;
      else if (/^ {4}\S/.test(line)) inDeps = false;
      const dep = inDeps && current ? /^ {6}('?[^':]+'?):\s*(\S+)\s*$/.exec(line) : null;
      if (dep && current) deps.get(current)?.push(target(unquote(dep[1] ?? ''), unquote(dep[2] ?? '')));
    }
  }
  return { deps, direct };
}

const olderThanFix = (version: string): boolean => {
  const parts = version.split('.').map(Number);
  for (let i = 0; i < FIXED_ZOD.length; i++) {
    const a = parts[i] ?? 0;
    const b = FIXED_ZOD[i] ?? 0;
    if (a !== b) return a < b;
  }
  return false;
};

export function lockfileProblems(lockText: string): string[] {
  const { deps, direct } = readLock(lockText);
  const dependents = (key: string): string[] =>
    [...deps].filter(([, list]) => list.includes(key)).map(([from]) => from);
  const problems: string[] = [];
  for (const name of ['chromium-bidi', 'puppeteer-core', 'zod']) {
    if (direct.has(name))
      problems.push(`the project itself depends on ${name}; only lighthouse may bring it in`);
  }
  for (const key of deps.keys()) {
    const name = nameOf(key);
    if (name === 'zod' && olderThanFix(versionOf(key))) {
      for (const from of dependents(key)) {
        if (!(nameOf(from) === 'chromium-bidi' && versionOf(from) === '17.0.2')) {
          problems.push(`${from} depends on ${key}, which has ${ADVISORY_ID}; only chromium-bidi@17.0.2 may`);
        }
      }
    }
    if (name === 'chromium-bidi') {
      for (const from of dependents(key)) {
        if (nameOf(from) !== 'puppeteer-core')
          problems.push(`${from} brings in ${key}; only puppeteer-core may`);
      }
    }
    if (name === 'puppeteer-core') {
      for (const from of dependents(key)) {
        if (nameOf(from) !== 'lighthouse') problems.push(`${from} brings in ${key}; only lighthouse may`);
      }
    }
  }
  return problems;
}

// the advisory may only be ignored while the override that keeps it on its path is in place
export function auditIgnoreProblems(workspaceText: string): string[] {
  if (!workspaceText.includes(ADVISORY_ID) || workspaceText.includes(OVERRIDE_LINE)) return [];
  return [
    `${ADVISORY_ID} is ignored without the ${OVERRIDE_LINE} override that keeps it on its reviewed path`,
  ];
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
