import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { EM_DASH, LOCAL_PATHS, PLAIN_TRAILER, noreplyIdentity } from '../support/tripwires.ts';
import { scanFiles, scanHistory } from '../../tooling/leak-check.ts';

// The repo and history scans end to end, on a throwaway git repo.

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const me = noreplyIdentity('Someone', 123);
const [name = '', email = ''] = me.replace('>', '').split(' <');

async function repo(): Promise<{ dir: string; git: (...args: string[]) => string }> {
  const dir = await mkdtemp(join(tmpdir(), 'leaks-'));
  dirs.push(dir);
  const git = (...args: string[]): string =>
    execFileSync('git', ['-c', `user.name=${name}`, '-c', `user.email=${email}`, ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email },
    });
  git('init', '--quiet');
  return { dir, git };
}

describe('scanFiles', () => {
  it('finds leaks in tracked and new files, and in dist with the dist rules', async () => {
    const { dir, git } = await repo();
    await writeFile(join(dir, 'clean.md'), 'Fine text.\n');
    await writeFile(join(dir, 'notes.md'), `one${EM_DASH}two\n`);
    git('add', 'clean.md', 'notes.md');
    await writeFile(join(dir, 'new.txt'), `see ${LOCAL_PATHS['unix home'] ?? ''}\n`);
    await mkdir(join(dir, 'dist'));
    await writeFile(join(dir, 'dist', 'index.html'), '<p>x</p><!-- build note -->\n');
    await writeFile(join(dir, '.gitignore'), 'dist/\n');
    const found = scanFiles(dir).map((leak) => `${leak.source}:${String(leak.line)}:${leak.kind}`);
    expect(found).toEqual(['new.txt:1:path', 'notes.md:1:dash', 'dist/index.html:1:html-comment']);
  });

  it('skips files git ignores, apart from dist', async () => {
    const { dir } = await repo();
    await writeFile(join(dir, '.gitignore'), 'ignored.txt\n');
    await writeFile(join(dir, 'ignored.txt'), `one${EM_DASH}two\n`);
    expect(scanFiles(dir)).toEqual([]);
  });
});

describe('scanHistory', () => {
  it('a clean history passes', async () => {
    const { dir, git } = await repo();
    await writeFile(join(dir, 'a.txt'), 'a\n');
    git('add', 'a.txt');
    git('commit', '--quiet', '-m', 'feat: first');
    expect(await scanHistory(dir)).toEqual({ leaks: [], identities: [] });
  });

  it('flags a trailer in any commit message', async () => {
    const { dir, git } = await repo();
    await writeFile(join(dir, 'a.txt'), 'a\n');
    git('add', 'a.txt');
    git('commit', '--quiet', '-m', 'feat: first', '-m', PLAIN_TRAILER);
    const { leaks } = await scanHistory(dir);
    expect(leaks.map((leak) => leak.kind)).toEqual(['trailer']);
  });

  it('flags a commit made under another identity', async () => {
    const { dir, git } = await repo();
    await writeFile(join(dir, 'a.txt'), 'a\n');
    git('add', 'a.txt');
    git('commit', '--quiet', '-m', 'feat: first');
    await writeFile(join(dir, 'b.txt'), 'b\n');
    git('add', 'b.txt');
    git(
      '-c',
      'user.name=Other',
      '-c',
      `user.email=${['other', 'example.com'].join(String.fromCodePoint(0x40))}`,
      'commit',
      '--quiet',
      '-m',
      'feat: second',
    );
    const { identities } = await scanHistory(dir);
    expect(identities.join('\n')).toContain('author email is not a GitHub noreply address');
  });
});
