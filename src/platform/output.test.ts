import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DRIVE_PATH } from '../../tests/support/tripwires.ts';
import { listPublicFiles, safeJoin, swapIn, writeSite } from './output.ts';

const dirs: string[] = [];
const tempDir = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), 'output-'));
  dirs.push(dir);
  return dir;
};
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('safeJoin', () => {
  it('joins paths inside the root', () => {
    expect(safeJoin('/site/dist', 'a/b.html')).toBe(join('/site/dist', 'a', 'b.html'));
  });

  it('refuses paths that leave the root', () => {
    for (const bad of ['../x', '/abs', 'a/../../x', DRIVE_PATH, '', '.', 'a/./b']) {
      expect(() => safeJoin('/site/dist', bad), bad).toThrow();
    }
  });
});

describe('writeSite', () => {
  it('writes files and copies under dist', async () => {
    const root = await tempDir();
    await writeFile(join(root, 'source.css'), 'p{}');
    const dist = join(root, 'dist');
    await writeSite(
      dist,
      [
        { path: 'index.html', contents: 'home' },
        { path: 'a/b.html', contents: 'b' },
      ],
      [{ from: join(root, 'source.css'), to: 'assets/site.css' }],
    );
    expect(await readFile(join(dist, 'index.html'), 'utf8')).toBe('home');
    expect(await readFile(join(dist, 'a', 'b.html'), 'utf8')).toBe('b');
    expect(await readFile(join(dist, 'assets', 'site.css'), 'utf8')).toBe('p{}');
  });

  it('replaces the previous dist and leaves no work folders behind', async () => {
    const root = await tempDir();
    const dist = join(root, 'dist');
    await mkdir(dist);
    await writeFile(join(dist, 'stale.html'), 'old');
    await writeSite(dist, [{ path: 'index.html', contents: 'new' }], []);
    expect(await readdir(dist)).toEqual(['index.html']);
    expect((await readdir(root)).sort()).toEqual(['dist']);
  });

  it('refuses a path that leaves dist and writes nothing', async () => {
    const root = await tempDir();
    const dist = join(root, 'dist');
    await expect(writeSite(dist, [{ path: '../escape.html', contents: 'x' }], [])).rejects.toThrow();
    expect(existsSync(join(root, 'escape.html'))).toBe(false);
    expect(existsSync(dist)).toBe(false);
  });

  it('refuses two files at the same path', async () => {
    const root = await tempDir();
    await writeFile(join(root, 'a.css'), 'x');
    await expect(
      writeSite(
        join(root, 'dist'),
        [{ path: 'a.css', contents: 'y' }],
        [{ from: join(root, 'a.css'), to: 'a.css' }],
      ),
    ).rejects.toThrow(/a\.css/);
  });

  it('a failed copy leaves the old dist alone', async () => {
    const root = await tempDir();
    const dist = join(root, 'dist');
    await mkdir(dist);
    await writeFile(join(dist, 'marker.html'), 'keep me');
    await expect(
      writeSite(
        dist,
        [{ path: 'index.html', contents: 'new' }],
        [{ from: join(root, 'missing.css'), to: 'x.css' }],
      ),
    ).rejects.toThrow();
    expect(await readFile(join(dist, 'marker.html'), 'utf8')).toBe('keep me');
    expect((await readdir(root)).sort()).toEqual(['dist']);
  });
});

describe('swapIn', () => {
  it('puts the old dist back when the new one cannot be moved in', async () => {
    const root = await tempDir();
    const dist = join(root, 'dist');
    await mkdir(dist);
    await writeFile(join(dist, 'marker.html'), 'keep me');
    await mkdir(join(root, 'dist.next'));
    let calls = 0;
    const flaky = async (from: string, to: string): Promise<void> => {
      calls += 1;
      if (calls === 2) throw new Error('locked');
      await rename(from, to);
    };
    await expect(swapIn(join(root, 'dist.next'), dist, flaky)).rejects.toThrow('locked');
    expect(await readFile(join(dist, 'marker.html'), 'utf8')).toBe('keep me');
    expect(existsSync(join(root, 'dist.old'))).toBe(false);
  });
});

describe('listPublicFiles', () => {
  it('lists every file with its path under dist', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'public', 'fonts'), { recursive: true });
    await writeFile(join(root, 'public', 'favicon.svg'), '<svg/>');
    await writeFile(join(root, 'public', 'fonts', 'a.woff2'), 'x');
    expect(await listPublicFiles(join(root, 'public'))).toEqual([
      { from: join(root, 'public', 'favicon.svg'), to: 'favicon.svg' },
      { from: join(root, 'public', 'fonts', 'a.woff2'), to: 'fonts/a.woff2' },
    ]);
  });

  it('a missing public folder lists nothing', async () => {
    expect(await listPublicFiles(join(await tempDir(), 'public'))).toEqual([]);
  });
});
