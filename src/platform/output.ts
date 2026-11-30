import { copyFile, mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import type { OutputFile } from '../models/output.ts';

// a file copied into dist as it is, from a path on disk to a path under dist
export interface CopyFile {
  readonly from: string;
  readonly to: string;
}

// Joins a path from inside the build to a root, refusing anything that could land outside it.
export function safeJoin(root: string, path: string): string {
  const parts = path.split('/');
  const plain = parts.every((part) => part !== '' && part !== '.' && part !== '..' && !/[\\:]/.test(part));
  if (!plain || isAbsolute(path)) throw new Error(`refusing to write outside dist: ${JSON.stringify(path)}`);
  const joined = join(root, ...parts);
  const back = relative(root, joined);
  if (back.startsWith('..') || isAbsolute(back)) throw new Error(`refusing to write outside dist: ${path}`);
  return joined;
}

// Writes the whole site to a sibling folder first and swaps it in at the end, so a failure at
// any point leaves the previous dist exactly as it was.
export async function writeSite(
  distDir: string,
  files: readonly OutputFile[],
  copies: readonly CopyFile[],
): Promise<void> {
  const seen = new Set<string>();
  for (const path of [...files.map((f) => f.path), ...copies.map((c) => c.to)]) {
    if (seen.has(path)) throw new Error(`two outputs want the same path: ${path}`);
    seen.add(path);
  }

  const next = `${distDir}.next`;
  // check every target before touching the disk
  const targets = [...files.map((f) => safeJoin(next, f.path)), ...copies.map((c) => safeJoin(next, c.to))];
  await rm(next, { recursive: true, force: true });
  try {
    for (const [index, file] of files.entries()) {
      const target = targets[index] ?? '';
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, file.contents);
    }
    for (const [index, copy] of copies.entries()) {
      const target = targets[files.length + index] ?? '';
      await mkdir(dirname(target), { recursive: true });
      await copyFile(copy.from, target);
    }
  } catch (error) {
    await rm(next, { recursive: true, force: true });
    throw error;
  }

  await swapIn(next, distDir);
}

// Moves the finished build into place. If that last move fails (a locked folder on Windows,
// say), the previous dist goes back where it was before the error is passed on.
export async function swapIn(
  next: string,
  distDir: string,
  move: (from: string, to: string) => Promise<void> = rename,
): Promise<void> {
  const old = `${distDir}.old`;
  await rm(old, { recursive: true, force: true });
  let hadOld = true;
  try {
    await move(distDir, old);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    hadOld = false;
  }
  try {
    await move(next, distDir);
  } catch (error) {
    if (hadOld) await move(old, distDir);
    throw error;
  }
  await rm(old, { recursive: true, force: true });
}

// Everything under public/, copied to the same path under dist.
export async function listPublicFiles(publicDir: string): Promise<CopyFile[]> {
  let entries;
  try {
    entries = await readdir(publicDir, { recursive: true, withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const from = join(entry.parentPath, entry.name);
      return { from, to: relative(publicDir, from).split(sep).join('/') };
    })
    .sort((a, b) => (a.to < b.to ? -1 : 1));
}
