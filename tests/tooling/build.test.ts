import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { ContentError } from '../../src/models/content-error.ts';
import { build } from '../../src/main.ts';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

// a temp root with the real content and public files and a stand-in client build
async function fakeRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'build-'));
  dirs.push(root);
  await cp(join(repo, 'content'), join(root, 'content'), { recursive: true });
  await cp(join(repo, 'public'), join(root, 'public'), { recursive: true });
  const client = join(root, '.build', 'client');
  await mkdir(join(client, '.vite'), { recursive: true });
  await mkdir(join(client, 'assets'), { recursive: true });
  await writeFile(join(client, 'assets', 'app-test1.js'), 'document.documentElement.dataset.js="on";');
  await writeFile(join(client, 'assets', 'site-test2.css'), 'p{margin:0}');
  await writeFile(
    join(client, '.vite', 'manifest.json'),
    JSON.stringify({
      'src/controllers/client/main.ts': { file: 'assets/app-test1.js', isEntry: true },
      'src/views/styles/main.css': { file: 'assets/site-test2.css', isEntry: true },
    }),
  );
  return root;
}

const listDist = async (root: string): Promise<string[]> =>
  (await readdir(join(root, 'dist'), { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) =>
      join(entry.parentPath, entry.name)
        .slice(join(root, 'dist').length + 1)
        .replaceAll('\\', '/'),
    )
    .sort();

describe('build', () => {
  it('builds index, 404, the favicon and the two client files, nothing else', async () => {
    const root = await fakeRoot();
    await build({ root, buildDate: '2026-11-30' });
    expect(await listDist(root)).toEqual([
      '404.html',
      'assets/app-test1.js',
      'assets/site-test2.css',
      'favicon.svg',
      'index.html',
    ]);
    const home = await readFile(join(root, 'dist', 'index.html'), 'utf8');
    expect(home).toContain('<h1>Karim Elkashef</h1>');
    expect(home).toContain('src="/assets/app-test1.js" integrity="sha384-');
    // the space before a link is part of the sentence
    expect(home).toContain('lives on <a href="https://github.com/KarimElkashef8236"');
  });

  it('bad content leaves the old dist alone', async () => {
    const root = await fakeRoot();
    await mkdir(join(root, 'dist'));
    await writeFile(join(root, 'dist', 'marker.html'), 'old build');
    await writeFile(join(root, 'content', 'site.json'), JSON.stringify({ nmae: 'typo' }));
    await expect(build({ root, buildDate: '2026-11-30' })).rejects.toBeInstanceOf(ContentError);
    expect(await readFile(join(root, 'dist', 'marker.html'), 'utf8')).toBe('old build');
    expect(existsSync(join(root, 'dist.next'))).toBe(false);
  });

  it('a missing client build fails with a hint', async () => {
    const root = await fakeRoot();
    await rm(join(root, '.build'), { recursive: true });
    await expect(build({ root, buildDate: '2026-11-30' })).rejects.toThrow(/manifest\.json/);
  });
});
