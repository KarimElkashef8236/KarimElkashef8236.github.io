import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CLIENT_ENTRIES, loadClientAssets, sriSha384 } from './client-assets.ts';

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function clientDir(manifest: unknown, files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'client-'));
  dirs.push(dir);
  await mkdir(join(dir, '.vite'), { recursive: true });
  await mkdir(join(dir, 'assets'), { recursive: true });
  await writeFile(join(dir, '.vite', 'manifest.json'), JSON.stringify(manifest));
  for (const [path, text] of Object.entries(files)) await writeFile(join(dir, path), text);
  return dir;
}

const goodManifest = {
  [CLIENT_ENTRIES.js]: { file: 'assets/app-abc123.js', isEntry: true },
  [CLIENT_ENTRIES.css]: { file: 'assets/site-def456.css', isEntry: true },
};
const sri = (text: string): string => `sha384-${createHash('sha384').update(text).digest('base64')}`;

describe('sriSha384', () => {
  it('matches a known vector', () => {
    expect(sriSha384(new TextEncoder().encode('abc'))).toBe(
      'sha384-ywB1P0WjXou1oD1pmsZQBycsMqsO3tFjGotgWkP/W+2AhgcroefMI1i67KE0yCWn',
    );
  });
});

describe('loadClientAssets', () => {
  it('maps manifest entries to /assets urls with integrity', async () => {
    const dir = await clientDir(goodManifest, {
      'assets/app-abc123.js': 'console.log(1)',
      'assets/site-def456.css': 'p{}',
    });
    const { assets, copies } = await loadClientAssets(dir);
    expect(assets).toEqual({
      js: { href: '/assets/app-abc123.js', integrity: sri('console.log(1)') },
      css: [{ href: '/assets/site-def456.css', integrity: sri('p{}') }],
    });
    expect(copies).toEqual([
      { from: join(dir, 'assets', 'app-abc123.js'), to: 'assets/app-abc123.js' },
      { from: join(dir, 'assets', 'site-def456.css'), to: 'assets/site-def456.css' },
    ]);
  });

  it('fails when an entry is missing', async () => {
    const dir = await clientDir({ [CLIENT_ENTRIES.js]: goodManifest[CLIENT_ENTRIES.js] }, {});
    await expect(loadClientAssets(dir)).rejects.toThrow(/main\.css/);
  });

  it('refuses a manifest file outside assets/', async () => {
    const dir = await clientDir(
      { ...goodManifest, [CLIENT_ENTRIES.js]: { file: '../outside.js', isEntry: true } },
      { 'assets/site-def456.css': 'p{}' },
    );
    await expect(loadClientAssets(dir)).rejects.toThrow(/outside\.js/);
  });

  it('refuses an entry of the wrong type', async () => {
    const dir = await clientDir(
      { ...goodManifest, [CLIENT_ENTRIES.css]: { file: 'assets/site-def456.js', isEntry: true } },
      { 'assets/app-abc123.js': 'x', 'assets/site-def456.js': 'x' },
    );
    await expect(loadClientAssets(dir)).rejects.toThrow(/\.css/);
  });
});
