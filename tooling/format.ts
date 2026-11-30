// Runs Prettier over exactly the files git would track: committed files plus new ones that no
// ignore rule (including the machine's own git exclude file) leaves out.
// Usage: node tooling/format.ts [--write]
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as prettier from 'prettier';

export function gitFiles(root: string): string[] {
  const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  });
  return [...new Set(out.split('\0').filter(Boolean))].filter((file) => existsSync(join(root, file))).sort();
}

// returns the files that weren't formatted (and formats them when write is set)
export async function formatProblems(root: string, options: { readonly write: boolean }): Promise<string[]> {
  const ignorePath = ['.gitignore', '.prettierignore'].map((name) => join(root, name));
  const problems: string[] = [];
  for (const file of gitFiles(root)) {
    const path = join(root, file);
    const info = await prettier.getFileInfo(path, { ignorePath });
    if (info.ignored || info.inferredParser === null) continue;
    const config = (await prettier.resolveConfig(path)) ?? {};
    const text = await readFile(path, 'utf8');
    const formatted = await prettier.format(text, { ...config, filepath: path });
    if (formatted === text) continue;
    problems.push(file);
    if (options.write) await writeFile(path, formatted);
  }
  return problems;
}

if (import.meta.main) {
  const write = process.argv.includes('--write');
  const problems = await formatProblems(process.cwd(), { write });
  for (const file of problems) console.log(`${write ? 'formatted' : 'not formatted'}: ${file}`);
  if (!write && problems.length > 0) {
    console.error(`${String(problems.length)} file(s) need formatting. Run pnpm format.`);
    process.exitCode = 1;
  } else if (!write) {
    console.log('All files are formatted.');
  }
}
