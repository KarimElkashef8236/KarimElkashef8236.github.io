// Runs Lighthouse against the built site, served the way Pages serves it, in Playwright's own
// Chromium: three runs per page and form factor, budgets checked on the median. Reports are kept
// in lighthouse-reports/ (git-ignored). CI keeps them as a 7-day run artifact only when a budget
// fails, and nothing is sent to any outside service.
// Usage: node tooling/lighthouse.ts  (after pnpm build)
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { chromium } from '@playwright/test';
import lighthouse, { desktopConfig } from 'lighthouse';
import { CATEGORIES, checkBudgets, median, summarize, type LighthouseSummary } from './lighthouse-budgets.ts';
import { startServer } from './serve.ts';

const SITE_PORT = 4174;
const RUNS = 3;
// the 404 page is audited at its own path, which answers 200: Lighthouse won't audit a 404 status
const PAGES = ['/', '/404.html'];
const FORM_FACTORS = ['mobile', 'desktop'] as const;
const REPORTS = 'lighthouse-reports';

const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      probe.close(() => {
        resolve(typeof address === 'object' && address ? address.port : 0);
      });
    });
  });

const format = (summary: LighthouseSummary): string =>
  [
    `${summary.url} (${summary.formFactor})`,
    CATEGORIES.map((id) => `${id} ${String(summary.scores[id])}`).join(', '),
    `bytes: document ${String(summary.bytes.document)}, script ${String(summary.bytes.script)}, stylesheet ${String(summary.bytes.stylesheet)}, total ${String(summary.bytes.total)}`,
    `third-party requests ${String(summary.thirdPartyRequests)}`,
  ].join('\n  ');

async function main(): Promise<number> {
  if (!existsSync('dist/index.html')) {
    console.error('No built site in dist/; run pnpm build first.');
    return 1;
  }
  await mkdir(REPORTS, { recursive: true });
  const server = await startServer('dist', SITE_PORT);
  const debugPort = await freePort();
  // Playwright's Chromium runs without the OS sandbox in containers, where there are no user
  // namespaces for it; these runs only ever load our own pages from localhost
  const browser = await chromium.launch({ args: [`--remote-debugging-port=${String(debugPort)}`] });
  const problems: string[] = [];
  try {
    for (const path of PAGES) {
      for (const formFactor of FORM_FACTORS) {
        const runs: LighthouseSummary[] = [];
        for (let run = 1; run <= RUNS; run++) {
          const result = await lighthouse(
            `http://127.0.0.1:${String(SITE_PORT)}${path}`,
            { port: debugPort, output: 'json', logLevel: 'error', onlyCategories: [...CATEGORIES] },
            formFactor === 'desktop' ? desktopConfig : undefined,
          );
          if (!result) throw new Error(`Lighthouse returned nothing for ${path}`);
          const name = `${path === '/' ? 'home' : '404'}-${formFactor}-${String(run)}.json`;
          await writeFile(`${REPORTS}/${name}`, JSON.stringify(result.lhr, null, 2));
          runs.push(summarize(result.lhr));
        }
        const summary = median(runs);
        console.log(`median of ${String(RUNS)}: ${format(summary)}`);
        problems.push(...checkBudgets(summary));
      }
    }
  } finally {
    await browser.close();
    await new Promise<void>((done) => server.close(() => done()));
  }
  for (const problem of problems) console.error(`over budget: ${problem}`);
  console.log(`${String(problems.length)} budget problems`);
  return problems.length > 0 ? 1 : 0;
}

process.exitCode = await main();
