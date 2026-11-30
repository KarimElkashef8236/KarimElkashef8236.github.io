// docs/deps.md holds a seven-point review for every direct dependency and the toolchain.
// This keeps the doc and the pins in step.

export type EntryKind = 'runtime' | 'dev' | 'toolchain';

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

export function depsDocProblems(pins: Pins, text: string): string[] {
  const entries = parseDepsDoc(text);
  const expected: { name: string; version: string; kind: EntryKind }[] = [
    ...Object.entries(pins.toolchain).map(([name, version]) => ({
      name,
      version,
      kind: 'toolchain' as const,
    })),
    ...Object.entries(pins.runtime).map(([name, version]) => ({ name, version, kind: 'runtime' as const })),
    ...Object.entries(pins.dev).map(([name, version]) => ({ name, version, kind: 'dev' as const })),
  ];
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

  for (const entry of entries) {
    if (!['runtime', 'dev', 'toolchain'].includes(entry.kind)) continue;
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
