import { defineConfig } from 'vitest/config';

export default defineConfig({
  // views are Preact components, so JSX goes through Preact's automatic runtime
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'tests/tooling/**/*.test.ts'],
    environment: 'node',
    // a stray .only or a snapshot rewrite fails here just as it does in CI
    allowOnly: false,
    update: false,
    reporters: ['default', 'junit'],
    outputFile: { junit: 'test-results/unit.xml' },
  },
});
