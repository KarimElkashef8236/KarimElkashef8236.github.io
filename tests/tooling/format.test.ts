import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { formatProblems, gitFiles } from '../../tooling/format.ts';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function repo(files: Record<string, string>, exclude = ''): string {
  const dir = mkdtempSync(join(tmpdir(), 'format-'));
  dirs.push(dir);
  execFileSync('git', ['init', '--quiet'], { cwd: dir });
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  writeFileSync(join(dir, '.git', 'info', 'exclude'), exclude);
  return dir;
}

describe('format', () => {
  it('lists the files git would track, skipping ignored and locally excluded ones', () => {
    const dir = repo(
      {
        'a.ts': 'x',
        'sub/b.json': '{}',
        'built/c.js': 'x',
        'local/d.json': '{}',
        '.gitignore': 'built/\n',
      },
      '/local/\n',
    );
    expect(gitFiles(dir)).toEqual(['.gitignore', 'a.ts', 'sub/b.json']);
  });

  it('reports badly formatted files and passes good ones', async () => {
    const dir = repo({
      'good.ts': "export const a = 'x';\n",
      'bad.ts': 'export const a = "x"\n',
      '.prettierrc.json': '{ "singleQuote": true }\n',
    });
    expect(await formatProblems(dir, { write: false })).toEqual(['bad.ts']);
  });

  it('respects .prettierignore', async () => {
    const dir = repo({ 'bad.ts': 'export const a = "x"\n', '.prettierignore': 'bad.ts\n' });
    expect(await formatProblems(dir, { write: false })).toEqual([]);
  });

  it('fixes files in write mode', async () => {
    const dir = repo({ 'bad.ts': 'export const a = "x"\n', '.prettierrc.json': '{ "singleQuote": true }\n' });
    expect(await formatProblems(dir, { write: true })).toEqual(['bad.ts']);
    expect(await formatProblems(dir, { write: false })).toEqual([]);
  });
});
