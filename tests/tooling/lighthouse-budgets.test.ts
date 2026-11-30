import { describe, expect, it } from 'vitest';
import {
  BUDGETS,
  checkBudgets,
  median,
  summarize,
  type LighthouseSummary,
} from '../../tooling/lighthouse-budgets.ts';

// A minimal report built in the test: only the fields summarize reads. No saved report is
// committed; pnpm lighthouse itself proves summarize reads a real run.
interface LhrParts {
  readonly url?: string;
  readonly formFactor?: 'mobile' | 'desktop';
  readonly scores?: Partial<Record<string, number | null>>;
  readonly bytes?: Partial<Record<string, number>>;
  readonly thirdParty?: number;
  readonly crawlable?: boolean;
}

function lhr(parts: LhrParts = {}): unknown {
  const scores = { performance: 1, accessibility: 1, 'best-practices': 1, seo: 1, ...parts.scores };
  const bytes = {
    document: 1000,
    script: 400,
    stylesheet: 600,
    image: 0,
    font: 0,
    total: 2000,
    ...parts.bytes,
  };
  return {
    requestedUrl: parts.url ?? 'http://127.0.0.1:4174/',
    configSettings: { formFactor: parts.formFactor ?? 'mobile' },
    categories: Object.fromEntries(Object.entries(scores).map(([id, score]) => [id, { id, score }])),
    audits: {
      'is-crawlable': { score: parts.crawlable === false ? 0 : 1 },
      'resource-summary': {
        details: {
          items: [
            ...Object.entries(bytes).map(([resourceType, transferSize]) => ({
              resourceType,
              transferSize,
              requestCount: 1,
            })),
            { resourceType: 'third-party', transferSize: 0, requestCount: parts.thirdParty ?? 0 },
          ],
        },
      },
    },
  };
}

const clean = (): LighthouseSummary => summarize(lhr());

describe('summarize', () => {
  it('reads scores and resource bytes', () => {
    expect(
      summarize(lhr({ scores: { performance: 0.97 }, bytes: { script: 321 }, formFactor: 'desktop' })),
    ).toEqual({
      url: 'http://127.0.0.1:4174/',
      formFactor: 'desktop',
      scores: { performance: 0.97, accessibility: 1, 'best-practices': 1, seo: 1 },
      bytes: { document: 1000, script: 321, stylesheet: 600, image: 0, font: 0, total: 2000 },
      thirdPartyRequests: 0,
      noindex: false,
    });
  });

  it('treats a missing score as zero and spots a noindex page', () => {
    const summary = summarize(lhr({ scores: { seo: null }, crawlable: false }));
    expect(summary.scores.seo).toBe(0);
    expect(summary.noindex).toBe(true);
  });

  it.each(['document', 'script', 'stylesheet', 'image', 'font', 'total', 'third-party'])(
    'refuses a report whose resource summary has no %s row',
    (row) => {
      const report = lhr() as {
        audits: { 'resource-summary': { details: { items: { resourceType: string }[] } } };
      };
      const details = report.audits['resource-summary'].details;
      details.items = details.items.filter((item) => item.resourceType !== row);
      expect(() => summarize(report)).toThrow(row);
    },
  );

  it('refuses something that is not a report', () => {
    expect(() => summarize({})).toThrow(/report/);
    expect(() => summarize(null)).toThrow(/report/);
  });
});

describe('median', () => {
  it('picks the middle run per metric', () => {
    const runs = [0.91, 0.99, 0.95].map((performance, i) =>
      summarize(lhr({ scores: { performance }, bytes: { total: [3000, 1000, 2000][i] ?? 0 } })),
    );
    const middle = median(runs);
    expect(middle.scores.performance).toBe(0.95);
    expect(middle.bytes.total).toBe(2000);
  });

  it('needs at least one run', () => {
    expect(() => median([])).toThrow();
  });
});

describe('checkBudgets', () => {
  it('a clean summary passes', () => {
    expect(checkBudgets(clean())).toEqual([]);
  });

  it.each([
    ['performance', 0.94],
    ['accessibility', 0.99],
    ['best-practices', 0.99],
    ['seo', 0.89],
  ])('%s below its threshold fails on its own', (category, score) => {
    const problems = checkBudgets(summarize(lhr({ scores: { [category]: score } })));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(category);
  });

  it.each(Object.entries(BUDGETS.bytes))('%s bytes over the budget fail on their own', (kind, limit) => {
    const bytes = { [kind]: limit + 1, ...(kind === 'total' ? {} : { total: 2000 }) };
    const problems = checkBudgets(summarize(lhr({ bytes })));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(kind);
  });

  it('any third-party request fails', () => {
    expect(checkBudgets(summarize(lhr({ thirdParty: 1 })))).toEqual([
      'http://127.0.0.1:4174/ (mobile): 1 third-party requests, budget 0',
    ]);
  });

  it("SEO isn't checked on noindex pages", () => {
    expect(checkBudgets(summarize(lhr({ scores: { seo: 0.5 }, crawlable: false })))).toEqual([]);
  });
});
