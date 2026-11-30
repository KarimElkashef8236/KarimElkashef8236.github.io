// Policy for GitHub Actions workflows: pinned actions and images, least-privilege permissions per
// job, no secrets or tokens, no expressions inside run, no caches, frozen installs without
// scripts, short-lived artifacts, and a deploy that only runs from main after every check.
// It reads the block-style YAML this repo writes; anything it can't follow is a problem too.

interface YamlNode {
  readonly key: string;
  value: string;
  // the value as written on the key's own line, before a block scalar pulls in the lines below
  readonly inline: string;
  readonly line: number;
  readonly raw: string;
  readonly indent: number;
  readonly item: boolean;
  readonly children: YamlNode[];
}

const stripComment = (text: string): string => text.replace(/\s+#.*$/, '');

function parse(text: string): YamlNode[] {
  const root: YamlNode = {
    key: '',
    value: '',
    inline: '',
    line: 0,
    raw: '',
    indent: -1,
    item: false,
    children: [],
  };
  const stack: YamlNode[] = [root];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? '';
    if (raw.trim() === '' || raw.trim().startsWith('#')) continue;
    const indent = raw.length - raw.trimStart().length;
    let content = raw.trim();
    const item = content.startsWith('- ');
    if (item) content = content.slice(2);
    const match = /^([^:\s][^:]*?):(?:\s+(.*))?$/.exec(stripComment(content));
    // 'on' and "on" are the same key as on
    const key = match ? (match[1] ?? '').replace(/^(['"])(.*)\1$/, '$2') : '';
    let value = match ? (match[2] ?? '').trim() : content;
    const inline = value;
    // block scalars (run: |) swallow every deeper line as text
    if (/^[|>][-+]?$/.test(value)) {
      const block: string[] = [];
      while (i + 1 < lines.length) {
        const next = lines[i + 1] ?? '';
        if (next.trim() !== '' && next.length - next.trimStart().length <= indent + (item ? 2 : 0)) break;
        block.push(next.trim());
        i += 1;
      }
      value = block.join('\n');
    }
    while ((stack.at(-1)?.indent ?? -1) >= indent) {
      const top = stack.at(-1);
      // keys under a list item sit two columns right of its dash
      if (top?.item && indent === top.indent + 2 && !item) break;
      stack.pop();
    }
    const node: YamlNode = { key, value, inline, line: i + 1, raw, indent, item, children: [] };
    (stack.at(-1) ?? root).children.push(node);
    stack.push(node);
  }
  return root.children;
}

const child = (node: YamlNode | undefined, key: string): YamlNode | undefined =>
  node?.children.find((c) => c.key === key);
// a scalar as YAML reads it: 'true', "true" and true are the same value
const scalar = (value: string | undefined): string | undefined => value?.replace(/^(['"])(.*)\1$/, '$2');
const isFalse = (value: string | undefined): boolean => scalar(value)?.toLowerCase() === 'false';

// the only flow-style values this parser accepts, exactly as reviewed; anything else in { } or
// [ ] is a structure it doesn't follow, so it fails instead of being misread
const REVIEWED_FLOW = new Set([
  'permissions: {}',
  "branches: [main, 'm[0-9]*-*']",
  'branches: [main]',
  'needs: [build, e2e, lighthouse, secrets]',
]);
const walk = (nodes: readonly YamlNode[]): YamlNode[] => nodes.flatMap((n) => [n, ...walk(n.children)]);

const REVIEWED_PERMISSIONS: Readonly<Record<string, string>> = {
  build: 'contents: read',
  e2e: 'contents: read',
  lighthouse: 'contents: read',
  secrets: 'contents: read',
  deploy: 'id-token: write, pages: write',
};
const DIGEST_JOBS = ['e2e', 'lighthouse', 'secrets'];
// no dot folders: upload-artifact skips hidden paths, so such an upload would silently be empty
const ARTIFACT_PATHS = new Set(['dist', 'playwright-report', 'lighthouse-reports']);
const EXPRESSION = ['$', '{{'].join('');
// the exact reviewed condition for anything that publishes
const MAIN_ONLY =
  "github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')";

export function checkWorkflow(text: string, file: string): string[] {
  const problems: string[] = [];
  const at = (node: YamlNode | undefined, problem: string): void => {
    problems.push(`${file}:${String(node?.line ?? 0)}: ${problem}`);
  };
  const top = parse(text);
  const all = walk(top);

  // triggers
  const on = top.find((n) => n.key === 'on');
  if (!on) at(undefined, 'the workflow has no triggers (on)');
  if (!top.some((n) => n.key === 'jobs')) at(undefined, 'the workflow has no jobs');
  for (const banned of ['pull_request_target', 'workflow_run', 'issue_comment']) {
    if (on?.children.some((c) => c.key === banned) || new RegExp(`\\b${banned}\\b`).test(on?.value ?? '')) {
      at(on, `the ${banned} trigger isn't allowed`);
    }
  }

  // permissions
  const topPermissions = top.find((n) => n.key === 'permissions');
  if (topPermissions?.value !== '{}') at(topPermissions, 'top-level permissions must be {}');

  // YAML this parser can't follow: flow style beyond the reviewed lists (a whole step in { }
  // included), anchors, aliases, tags, complex keys and merges. Checked on what each line says,
  // so a run block gets no exemption.
  for (const node of all) {
    const head = node.key === '' ? node.inline : node.key;
    if (/^[?:]/.test(head)) at(node, 'no complex keys (? or :): write plain keys');
    if (/^[{[]/.test(node.key)) at(node, 'no flow-style { } or [ ] steps or keys');
    if (/^[&*]/.test(node.key) || /^[&*]/.test(node.inline)) {
      at(node, 'no anchors or aliases: write the values out');
    }
    if (/^!/.test(node.key) || /^!/.test(node.inline)) at(node, 'no tags (!): write plain values');
    if (node.key === '<<') at(node, 'no merge keys (<<): write the values out');
    if (/^[{[]/.test(node.inline) && !REVIEWED_FLOW.has(`${node.key}: ${node.inline}`)) {
      at(node, 'no flow-style { } or [ ] values beyond the reviewed lists');
    }
  }

  // anything that reads secrets or the token, or skips e2e projects
  for (const node of all) {
    if (/\bsecrets\./i.test(node.raw)) at(node, 'no secret may be used');
    if (/\bgithub\.token\b|\bGITHUB_TOKEN\b/.test(node.raw)) at(node, 'the workflow token may not be used');
    if (/\bE2E_SKIP\b/.test(node.raw)) at(node, 'E2E_SKIP is for local runs only; CI runs every project');
    if (node.key === 'cache' || /^actions\/cache@/.test(node.value))
      at(node, 'no cache: every run installs fresh');
  }

  // actions and images
  for (const node of all.filter((n) => n.key === 'uses')) {
    if (!/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(node.value) || !/#\s*v\d+\.\d+\.\d+\s*$/.test(node.raw)) {
      at(node, 'actions must be pinned to a full commit SHA with a # vX.Y.Z comment');
    }
  }
  // every image, whether a job container, a service or written inline
  for (const node of all.filter((n) => n.key === 'image' || (n.key === 'container' && n.value !== ''))) {
    if (!/@sha256:[0-9a-f]{64}$/.test(node.value)) at(node, 'container images must be pinned by digest');
  }
  // job containers and service containers alike
  const runtimes = [
    ...all.filter((n) => n.key === 'container'),
    ...all.filter((n) => n.key === 'services').flatMap((n) => n.children),
  ];
  for (const node of runtimes) {
    const options = scalar(child(node, 'options')?.value) ?? '';
    if (/--privileged/.test(options)) at(node, 'containers may not run privileged');
    if (!/(^|\s)--user 1001(\s|$)/.test(options)) at(node, 'containers run with --user 1001, not as root');
  }

  // run blocks
  for (const node of all.filter((n) => n.key === 'run')) {
    if (node.value.includes(EXPRESSION)) at(node, 'no expression inside run; pass values through env');
    if (/(^|[\s;&|])(printenv|env|set\s+-x)(\s|$|;)/m.test(node.value)) {
      at(node, 'run blocks may not print the environment or trace commands');
    }
    if (/\bpnpm install\b/.test(node.value)) {
      if (!node.value.includes('--frozen-lockfile')) at(node, 'pnpm install needs --frozen-lockfile');
      if (!node.value.includes('--ignore-scripts')) at(node, 'pnpm install needs --ignore-scripts');
    }
  }

  // per-step rules
  const steps = all.filter((n) => n.item && n.indent > 0);
  for (const step of steps) {
    const uses = step.key === 'uses' ? step.value : (child(step, 'uses')?.value ?? '');
    const withNode = child(step, 'with');
    const input = (name: string): string | undefined => scalar(child(withNode, name)?.value);
    if (uses.startsWith('actions/checkout@') && !isFalse(input('persist-credentials'))) {
      at(step, 'checkout needs persist-credentials: false');
    }
    if (uses.startsWith('actions/setup-node@') && !isFalse(input('package-manager-cache'))) {
      at(step, 'setup-node needs package-manager-cache: false');
    }
    if (/^actions\/upload-(pages-)?artifact@/.test(uses)) {
      if (!ARTIFACT_PATHS.has(input('path') ?? ''))
        at(step, 'artifacts may only upload dist or a report folder (path)');
      const retention = Number(input('retention-days'));
      if (!(retention >= 1 && retention <= 7)) at(step, 'artifacts need retention-days between 1 and 7');
      // fail closed: anything but an explicit false (or leaving it out) counts as on
      const hidden = input('include-hidden-files');
      if (hidden !== undefined && !isFalse(hidden)) at(step, 'artifacts may not include hidden files');
    }
    if (uses.startsWith('actions/upload-artifact@') && input('if-no-files-found') !== 'error') {
      at(step, 'report uploads need if-no-files-found: error, so an empty upload fails loudly');
    }
    const condition = step.key === 'if' ? step.value : child(step, 'if')?.value;
    if (uses.startsWith('actions/upload-pages-artifact@') && condition !== MAIN_ONLY) {
      at(step, `the Pages artifact is only built on main (if: ${MAIN_ONLY})`);
    }
  }

  // jobs
  const jobs = top.find((n) => n.key === 'jobs')?.children ?? [];
  for (const job of jobs) {
    const name = job.key;
    if (child(job, 'runs-on')?.value !== 'ubuntu-24.04') at(job, `${name}: runs-on must be ubuntu-24.04`);
    if (!child(job, 'timeout-minutes')) at(job, `${name}: needs timeout-minutes`);
    const permissions = child(job, 'permissions');
    const granted = permissions?.children
      .map((c) => `${c.key}: ${c.value}`)
      .sort()
      .join(', ');
    if (!permissions) at(job, `${name}: needs its own permissions`);
    else if (granted !== REVIEWED_PERMISSIONS[name]) {
      at(
        permissions,
        `${name}: permissions must be exactly ${REVIEWED_PERMISSIONS[name] ?? 'reviewed first'}`,
      );
    }
    const jobSteps = walk(job.children);
    const usesDeploy = jobSteps.some((n) => n.key === 'uses' && n.value.startsWith('actions/deploy-pages@'));
    if (name !== 'deploy' && (usesDeploy || granted?.includes('id-token'))) {
      at(job, `${name}: only the deploy job may deploy or ask for an id-token`);
    }
    if (DIGEST_JOBS.includes(name)) {
      const digest = jobSteps.find(
        (n) => n.key === 'run' && n.value.includes('tooling/dist-digest.ts dist --expect'),
      );
      const expected = digest && child(child(digest, 'env'), 'EXPECTED_DIST_DIGEST')?.value;
      if (!expected?.includes('needs.build.outputs.dist-digest')) {
        at(job, `${name}: must check its dist digest against the build job's`);
      }
    }
  }

  const deploy = jobs.find((j) => j.key === 'deploy');
  if (deploy) {
    if (child(deploy, 'if')?.value !== MAIN_ONLY) {
      at(deploy, `deploy may only run on main, for a push or a manual run (if: ${MAIN_ONLY})`);
    }
    const needs = (child(deploy, 'needs')?.value ?? '')
      .replace(/[[\]\s]/g, '')
      .split(',')
      .sort()
      .join(',');
    if (needs !== 'build,e2e,lighthouse,secrets')
      at(deploy, 'deploy needs build, e2e, lighthouse and secrets');
    if (child(child(deploy, 'environment'), 'name')?.value !== 'github-pages') {
      at(deploy, 'deploy runs in the github-pages environment');
    }
  }
  return problems;
}
