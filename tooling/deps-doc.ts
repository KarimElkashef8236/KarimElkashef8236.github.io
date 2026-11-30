// docs/deps.md holds a seven-point review for every direct dependency, the toolchain, every
// GitHub Action pinned in CI and every container image. This keeps the doc and the pins in step.

export const ENTRY_KINDS = ['toolchain', 'runtime', 'dev', 'action', 'image'] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

export interface DepEntry {
  readonly name: string;
  readonly version: string;
  readonly kind: string;
  readonly points: readonly string[];
}

export interface Pins {
  readonly runtime: Readonly<Record<string, string>>;
  readonly dev: Readonly<Record<string, string>>;
  readonly toolchain: Readonly<Record<string, string>>;
  // action name to commit SHA
  readonly action?: Readonly<Record<string, string>>;
  // image name to tag@sha256:digest
  readonly image?: Readonly<Record<string, string>>;
}

export const REVIEW_POINTS = [
  'What',
  'Why',
  'Optional',
  'License',
  'Security',
  'Size',
  'Alternatives',
] as const;

const HEADING = /^## (\S+) (\S+) \(([a-z]+)\)$/;
const POINT = /^- ([A-Z][a-z]+): \S/;

export function parseDepsDoc(text: string): DepEntry[] {
  const entries: { name: string; version: string; kind: string; points: string[] }[] = [];
  let current: (typeof entries)[number] | undefined;
  for (const line of text.split('\n')) {
    if (line.startsWith('## ')) {
      const m = HEADING.exec(line);
      current = m ? { name: m[1] ?? '', version: m[2] ?? '', kind: m[3] ?? '', points: [] } : undefined;
      if (current) entries.push(current);
      continue;
    }
    const point = current ? POINT.exec(line) : null;
    if (current && point?.[1]) current.points.push(point[1]);
  }
  return entries;
}

// the actions (by commit SHA) and container images (by digest) a workflow uses
export function pinsInWorkflow(text: string): {
  actions: Record<string, string>;
  images: Record<string, string>;
} {
  const actions: Record<string, string> = {};
  const images: Record<string, string> = {};
  for (const match of text.matchAll(/^\s*-?\s*uses:\s*([\w.-]+\/[\w./-]+)@([0-9a-f]{40})\b/gm)) {
    actions[match[1] ?? ''] = match[2] ?? '';
  }
  for (const match of text.matchAll(
    /^\s*image:\s*([^\s:]+(?:\/[^\s:]+)*):([^\s@]+@sha256:[0-9a-f]{64})\s*$/gm,
  )) {
    images[match[1] ?? ''] = match[2] ?? '';
  }
  return { actions, images };
}

export function depsDocProblems(pins: Pins, text: string): string[] {
  const entries = parseDepsDoc(text);
  const groups: Record<EntryKind, Readonly<Record<string, string>>> = {
    toolchain: pins.toolchain,
    runtime: pins.runtime,
    dev: pins.dev,
    action: pins.action ?? {},
    image: pins.image ?? {},
  };
  const expected = ENTRY_KINDS.flatMap((kind) =>
    Object.entries(groups[kind]).map(([name, version]) => ({ name, version, kind })),
  );
  const problems: string[] = [];

  for (const want of expected) {
    const found = entries.find(
      (e) => e.name === want.name && e.version === want.version && e.kind === want.kind,
    );
    if (!found) {
      problems.push(`docs/deps.md has no "## ${want.name} ${want.version} (${want.kind})" review`);
      continue;
    }
    const missing = REVIEW_POINTS.filter((p) => !found.points.includes(p));
    if (missing.length > 0) {
      problems.push(`docs/deps.md: ${want.name} ${want.version} is missing ${missing.join(', ')}`);
    }
  }

  // action and image reviews only count as stale when the caller passed those pins
  const checked = new Set<string>(['runtime', 'dev', 'toolchain']);
  if (pins.action) checked.add('action');
  if (pins.image) checked.add('image');
  for (const entry of entries) {
    if (!checked.has(entry.kind)) continue;
    const used = expected.some(
      (e) => e.name === entry.name && e.version === entry.version && e.kind === entry.kind,
    );
    if (!used) {
      problems.push(
        `docs/deps.md reviews ${entry.name} ${entry.version} (${entry.kind}), which isn't pinned`,
      );
    }
  }
  return problems;
}
