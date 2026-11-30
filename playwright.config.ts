import { defineConfig, devices } from '@playwright/test';

// End-to-end checks against the built dist, served the way GitHub Pages serves it.
// Run pnpm build first. Captures go into the HTML report (git-ignored), never into the repo.
const ENGINES = [
  { name: 'chromium', device: devices['Desktop Chrome'] },
  { name: 'firefox', device: devices['Desktop Firefox'] },
  { name: 'webkit', device: devices['Desktop Safari'] },
];

// E2E_SKIP=firefox (comma separated) leaves out projects a machine can't run, and says so.
// CI never sets it, so every project always runs there.
const skipped = new Set((process.env['E2E_SKIP'] ?? '').split(',').filter(Boolean));
// workers load this file too; only the main process says it
if (skipped.size > 0 && process.env['TEST_WORKER_INDEX'] === undefined) {
  console.warn(`Skipping e2e projects on this machine: ${[...skipped].join(', ')}`);
}

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: true,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: { baseURL: 'http://127.0.0.1:4173' },
  webServer: {
    command: 'node tooling/serve.ts dist --port 4173',
    url: 'http://127.0.0.1:4173/',
    reuseExistingServer: false,
  },
  projects: [
    ...ENGINES.filter(({ name }) => !skipped.has(name)).map(({ name, device }) => ({
      name,
      use: { ...device },
      testMatch: ['site.spec.ts', 'security.spec.ts', 'screens.spec.ts'],
    })),
    {
      name: 'no-js',
      use: { ...devices['Desktop Chrome'], javaScriptEnabled: false },
      testMatch: 'no-js.spec.ts',
    },
    {
      name: 'a11y',
      use: { ...devices['Desktop Chrome'] },
      testMatch: 'a11y.spec.ts',
    },
  ],
});
