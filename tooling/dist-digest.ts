// One hash for a whole dist: every file's sha256 and path, sorted, then hashed together. The CI
// build job publishes it, and the jobs that build again (e2e, Lighthouse, secrets) must get the
// same value, which proves the tested bytes are the bytes that get deployed.
// Usage: node tooling/dist-digest.ts dist [--github-output] [--expect]
import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

const sha256 = (data: string | Uint8Array): string => createHash('sha256').update(data).digest('hex');

export async function distDigest(
  dir: string,
): Promise<{ readonly lines: string[]; readonly digest: string }> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  // a link would be followed by the Pages upload but not hashed here, so it's refused
  const irregular = entries.filter((entry) => !entry.isFile() && !entry.isDirectory());
  if (irregular.length > 0) {
    throw new Error(`dist holds links or special files: ${irregular.map((e) => e.name).join(', ')}`);
  }
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort();
  const lines: string[] = [];
  for (const file of files) lines.push(`${sha256(await readFile(join(dir, ...file.split('/'))))}  ${file}`);
  return { lines, digest: sha256(`${lines.join('\n')}\n`) };
}

export function digestProblem(actual: string, expected: string | undefined): string | null {
  if (!expected) return 'EXPECTED_DIST_DIGEST is not set';
  return actual === expected ? null : `this dist differs from the one the build job made (${expected})`;
}

if (import.meta.main) {
  const dir = process.argv[2] ?? 'dist';
  const { lines, digest } = await distDigest(dir);
  for (const line of lines) console.log(line);
  console.log(`dist digest: ${digest}`);
  if (process.argv.includes('--github-output')) {
    const output = process.env['GITHUB_OUTPUT'];
    if (!output) throw new Error('--github-output needs GITHUB_OUTPUT');
    appendFileSync(output, `dist-digest=${digest}\n`);
  }
  if (process.argv.includes('--expect')) {
    const problem = digestProblem(digest, process.env['EXPECTED_DIST_DIGEST']);
    if (problem) {
      console.error(problem);
      process.exitCode = 1;
    }
  }
}
