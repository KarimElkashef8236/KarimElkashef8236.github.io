import { mkdir, mkdtemp, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { digestProblem, distDigest } from '../../tooling/dist-digest.ts';

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function dist(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'digest-'));
  dirs.push(dir);
  await mkdir(join(dir, 'assets'));
  await writeFile(join(dir, 'index.html'), '<p>home</p>');
  await writeFile(join(dir, 'assets', 'app.js'), 'x()');
  return dir;
}

describe('distDigest', () => {
  it('lists every file with its sha256, sorted by path, and hashes the list', async () => {
    const result = await distDigest(await dist());
    expect(result.lines.map((line) => line.split('  ')[1])).toEqual(['assets/app.js', 'index.html']);
    expect(result.lines[0]).toMatch(/^[0-9a-f]{64} {2}assets\/app\.js$/);
    expect(result.digest).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is the same for the same bytes', async () => {
    expect((await distDigest(await dist())).digest).toBe((await distDigest(await dist())).digest);
  });

  it('changes when a byte changes', async () => {
    const dir = await dist();
    const before = (await distDigest(dir)).digest;
    await writeFile(join(dir, 'index.html'), '<p>home!</p>');
    expect((await distDigest(dir)).digest).not.toBe(before);
  });

  it('changes when a file moves', async () => {
    const dir = await dist();
    const before = (await distDigest(dir)).digest;
    await rename(join(dir, 'index.html'), join(dir, 'home.html'));
    expect((await distDigest(dir)).digest).not.toBe(before);
  });
});

describe('links on disk', () => {
  it('refuses a dist with a symlink or junction in it', async () => {
    const dir = await dist();
    const outside = await mkdtemp(join(tmpdir(), 'outside-'));
    dirs.push(outside);
    await symlink(outside, join(dir, 'linked'), 'junction');
    await expect(distDigest(dir)).rejects.toThrow('linked');
  });
});

describe('digestProblem', () => {
  it('passes a match and names a mismatch or a missing expectation', () => {
    expect(digestProblem('a'.repeat(64), 'a'.repeat(64))).toBeNull();
    expect(digestProblem('a'.repeat(64), 'b'.repeat(64))).toContain('differs');
    expect(digestProblem('a'.repeat(64), undefined)).toContain('EXPECTED_DIST_DIGEST');
  });
});
