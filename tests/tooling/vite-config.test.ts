import { describe, expect, it } from 'vitest';
import config, { oneFilePerEntry } from '../../vite.config.ts';
import testConfig from '../../vitest.config.ts';

describe('vitest config', () => {
  it('refuses .only and never rewrites snapshots, locally as in CI', () => {
    expect(testConfig.test?.allowOnly).toBe(false);
    expect(testConfig.test?.update).toBe(false);
  });
});

type Hook = (this: { error: (message: string) => never }, options: unknown, bundle: unknown) => void;

const runGuard = (bundle: Record<string, unknown>): void => {
  const hook = oneFilePerEntry.generateBundle as unknown as Hook;
  hook.call(
    {
      error: (message: string) => {
        throw new Error(message);
      },
    },
    {},
    bundle,
  );
};

describe('client build config', () => {
  it('inlines nothing, ships no maps or preload polyfill and copies no public folder', () => {
    expect(config.publicDir).toBe(false);
    expect(config.build?.assetsInlineLimit).toBe(0);
    expect(config.build?.sourcemap).toBe(false);
    expect(config.build?.modulePreload).toEqual({ polyfill: false });
    expect(config.build?.manifest).toBe(true);
  });

  it('builds exactly the script and the stylesheet entries', () => {
    expect(config.build?.rolldownOptions?.input).toEqual({
      app: 'src/controllers/client/main.ts',
      site: 'src/views/styles/main.css',
    });
  });

  it('a split chunk fails the build', () => {
    expect(() => {
      runGuard({ 'assets/lazy-abc.js': { type: 'chunk', isEntry: false, fileName: 'assets/lazy-abc.js' } });
    }).toThrow('assets/lazy-abc.js is a split chunk');
  });

  it('entries and assets pass', () => {
    expect(() => {
      runGuard({
        'assets/app-abc.js': { type: 'chunk', isEntry: true, fileName: 'assets/app-abc.js' },
        'assets/site-abc.css': { type: 'asset', fileName: 'assets/site-abc.css' },
      });
    }).not.toThrow();
  });
});
