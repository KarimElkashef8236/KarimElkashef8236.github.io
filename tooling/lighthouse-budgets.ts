// The Lighthouse gate as plain data and pure functions: what a report says, the median of
// several runs, and which budgets that median breaks. tooling/lighthouse.ts does the running.

export const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'] as const;
export const BYTE_KINDS = ['document', 'script', 'stylesheet', 'image', 'font', 'total'] as const;
export type Category = (typeof CATEGORIES)[number];
export type ByteKind = (typeof BYTE_KINDS)[number];

export interface LighthouseSummary {
  readonly url: string;
  readonly formFactor: 'mobile' | 'desktop';
  readonly scores: Readonly<Record<Category, number>>;
  readonly bytes: Readonly<Record<ByteKind, number>>;
  readonly thirdPartyRequests: number;
  // the page asks not to be indexed (the 404), so SEO isn't scored
  readonly noindex: boolean;
}

// M0 budgets for the skeleton pages, both form factors. M1 replaces the byte numbers with the
// per-page budgets for the real site.
export const BUDGETS = {
  scores: { performance: 0.95, accessibility: 1, 'best-practices': 1, seo: 0.9 },
  bytes: { document: 15_000, script: 5_000, stylesheet: 10_000, total: 50_000 },
  thirdPartyRequests: 0,
} as const;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null;
const at = (value: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>((node, key) => (isRecord(node) ? node[key] : undefined), value);

export function summarize(lhr: unknown): LighthouseSummary {
  const items = at(lhr, 'audits', 'resource-summary', 'details', 'items');
  const url = at(lhr, 'requestedUrl');
  if (!Array.isArray(items) || typeof url !== 'string') {
    throw new Error('not a Lighthouse report with a resource summary');
  }
  const row = (type: string): Readonly<Record<string, unknown>> | undefined =>
    items.find(
      (item): item is Readonly<Record<string, unknown>> => isRecord(item) && item['resourceType'] === type,
    );
  const scores = Object.fromEntries(
    CATEGORIES.map((id) => {
      const score = at(lhr, 'categories', id, 'score');
      return [id, typeof score === 'number' ? score : 0];
    }),
  ) as Record<Category, number>;
  // a missing row would read as zero bytes and pass every budget, so it's an error instead
  const number = (type: string, field: string): number => {
    const value = row(type)?.[field];
    if (typeof value !== 'number') throw new Error(`the resource summary has no ${type} row with a ${field}`);
    return value;
  };
  const bytes = Object.fromEntries(BYTE_KINDS.map((kind) => [kind, number(kind, 'transferSize')])) as Record<
    ByteKind,
    number
  >;
  const thirdParty = number('third-party', 'requestCount');
  return {
    url,
    formFactor: at(lhr, 'configSettings', 'formFactor') === 'desktop' ? 'desktop' : 'mobile',
    scores,
    bytes,
    thirdPartyRequests: thirdParty,
    noindex: at(lhr, 'audits', 'is-crawlable', 'score') === 0,
  };
}

const middle = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

export function median(runs: readonly LighthouseSummary[]): LighthouseSummary {
  const [first] = runs;
  if (!first) throw new Error('median needs at least one run');
  return {
    ...first,
    scores: Object.fromEntries(CATEGORIES.map((id) => [id, middle(runs.map((r) => r.scores[id]))])) as Record<
      Category,
      number
    >,
    bytes: Object.fromEntries(
      BYTE_KINDS.map((kind) => [kind, middle(runs.map((r) => r.bytes[kind]))]),
    ) as Record<ByteKind, number>,
    thirdPartyRequests: middle(runs.map((r) => r.thirdPartyRequests)),
  };
}

export function checkBudgets(summary: LighthouseSummary): string[] {
  const where = `${summary.url} (${summary.formFactor})`;
  const problems: string[] = [];
  for (const id of CATEGORIES) {
    if (id === 'seo' && summary.noindex) continue;
    const minimum = BUDGETS.scores[id];
    if (summary.scores[id] < minimum) {
      problems.push(`${where}: ${id} score ${String(summary.scores[id])}, budget ${String(minimum)}`);
    }
  }
  for (const [kind, limit] of Object.entries(BUDGETS.bytes) as [ByteKind, number][]) {
    if (summary.bytes[kind] > limit) {
      problems.push(`${where}: ${kind} ${String(summary.bytes[kind])} bytes, budget ${String(limit)}`);
    }
  }
  if (summary.thirdPartyRequests > BUDGETS.thirdPartyRequests) {
    problems.push(
      `${where}: ${String(summary.thirdPartyRequests)} third-party requests, budget ${String(BUDGETS.thirdPartyRequests)}`,
    );
  }
  return problems;
}
