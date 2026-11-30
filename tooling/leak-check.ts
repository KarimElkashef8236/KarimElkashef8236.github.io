// Generic leak check for the repo, the build and the history: the dash family and hidden
// characters, local paths, source maps, and (in the build) HTML comments and generator tags.
// Commit messages may carry no trailers (nor anything shaped like one at the end) and no
// "generated with" line, and every commit has one identity with a GitHub noreply address.
// Findings name the file and line, never the text.
// Usage: node tooling/leak-check.ts [--files] [--history]
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { BANNED_CHARACTERS } from '../src/models/text.ts';
import { hasLocalPath } from './privacy-patterns.ts';

export type LeakKind =
  | 'dash'
  | 'hidden'
  | 'path'
  | 'source-map'
  | 'html-comment'
  | 'generator-meta'
  | 'trailer'
  | 'trailer-like'
  | 'generated-line';

export interface Leak {
  readonly source: string;
  // 1-based; 0 means the whole message
  readonly line: number;
  readonly kind: LeakKind;
}

export interface CommitIdentity {
  readonly hash: string;
  readonly author: string;
  readonly committer: string;
}

const codePoints = (...kinds: string[]): Set<number> =>
  new Set(BANNED_CHARACTERS.filter((b) => kinds.includes(b.kind)).flatMap((b) => b.codePoints));
const DASHES = codePoints('dash');
// the model's hidden and bidi characters, plus its C1 controls (C0 controls such as tab and
// carriage return are ordinary in files)
const HIDDEN = new Set([
  ...codePoints('hidden', 'bidi'),
  ...[...codePoints('control')].filter((codePoint) => codePoint >= 0x80),
]);

const hasAny = (line: string, set: ReadonlySet<number>): boolean =>
  [...line].some((ch) => set.has(ch.codePointAt(0) ?? 0));

export function findLeaks(text: string, source: string, options: { readonly dist: boolean }): Leak[] {
  const leaks: Leak[] = [];
  text.split('\n').forEach((line, index) => {
    const add = (kind: LeakKind): void => {
      leaks.push({ source, line: index + 1, kind });
    };
    if (hasAny(line, DASHES)) add('dash');
    if (hasAny(line, HIDDEN)) add('hidden');
    if (hasLocalPath(line, { minifiedScript: options.dist && source.endsWith('.js') })) add('path');
    if (/source\s*Mapping\s*URL/i.test(line)) add('source-map');
    if (options.dist && line.includes('<!--')) add('html-comment');
    if (options.dist && /<meta[^>]*\bname\s*=\s*["']?generator/i.test(line)) add('generator-meta');
  });
  return leaks;
}

// A child can exit without reading its input (git log never reads stdin). Writing to it then
// breaks the pipe: EPIPE on Linux, EOF on Windows. That's fine here; the exit status still
// decides whether the command worked.
const BROKEN_PIPE = new Set(['EPIPE', 'EOF']);

export function run(command: string, args: readonly string[], input?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      command,
      args,
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
      (error, stdout) => {
        if (error) reject(new Error(`${command} ${args[0] ?? ''} failed`, { cause: error }));
        else resolve(stdout);
      },
    );
    child.stdin?.on('error', (error: NodeJS.ErrnoException) => {
      if (!BROKEN_PIPE.has(error.code ?? '')) {
        reject(new Error(`${command} ${args[0] ?? ''} failed to take its input`, { cause: error }));
      }
    });
    if (input === undefined) child.stdin?.end();
    else child.stdin?.end(input);
  });
}

// at a line start, maybe behind an emoji, a bullet or other non-letters
const GENERATED = new RegExp(`^[^\\p{L}\\n]*${['Generated', 'with'].join('\\s+')}\\b`, 'imu');
// The shapes trailers come in. A hyphenated key starting with a letter ("Some-Key: value", but
// not a date) closing the message. Or, on any line after the subject, a key of up to 40
// characters whose value holds a bracketed email address (no @ before the @, so a long run of
// them can't be tried at every split). A plain one-word key ("Note: ...") is ordinary prose.
const HYPHENATED_KEY = /^\s*[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)+\s*:\s*\S/;
const KEYED_EMAIL = /^\s*[^:\s][^:]{0,39}:.*<[^<>\s@]+@[^<>\s]+>/;

// git only calls a block trailers when most of it looks like them, at the very end, and never
// looks inside the first paragraph; these shapes cover what it leaves out
function hasTrailerLikeLine(message: string): boolean {
  const text = message.trim();
  if (
    text
      .split('\n')
      .slice(1)
      .some((line) => KEYED_EMAIL.test(line))
  )
    return true;
  const paragraphs = text.split(/\n[ \t]*\n/);
  const last = (paragraphs.at(-1) ?? '').split('\n');
  const lines = paragraphs.length === 1 ? last.slice(1) : last;
  return lines.some((line) => HYPHENATED_KEY.test(line));
}

export async function commitMessageLeaks(message: string, hash: string): Promise<Leak[]> {
  const source = `commit ${hash}`;
  const leaks: Leak[] = [];
  // git's own trailer parser, so no trailer word has to be spelled out here. --no-divider reads
  // past a "---" line, which git would otherwise take as the start of a patch.
  const trailers = (await run('git', ['interpret-trailers', '--parse', '--no-divider'], message)).trim();
  if (trailers !== '') leaks.push({ source, line: 0, kind: 'trailer' });
  else if (hasTrailerLikeLine(message)) leaks.push({ source, line: 0, kind: 'trailer-like' });
  if (GENERATED.test(message)) leaks.push({ source, line: 0, kind: 'generated-line' });
  leaks.push(...findLeaks(message, source, { dist: false }));
  return leaks;
}

const NOREPLY = /@users\.noreply\.github\.com>$/;

export function identityProblems(commits: readonly CommitIdentity[]): string[] {
  const reference = commits[0]?.author;
  const problems: string[] = [];
  for (const commit of commits) {
    for (const role of ['author', 'committer'] as const) {
      const identity = commit[role];
      if (!NOREPLY.test(identity)) {
        problems.push(`commit ${commit.hash}: ${role} email is not a GitHub noreply address`);
      } else if (identity !== reference) {
        problems.push(`commit ${commit.hash}: ${role} differs from the first commit`);
      }
    }
  }
  return problems;
}

const TEXT_IN_DIST = /\.(html|css|js|svg|txt|xml|vtt|webmanifest)$/;

function repoFiles(root: string): string[] {
  const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  });
  return [...new Set(out.split('\0').filter(Boolean))].filter((file) => existsSync(join(root, file))).sort();
}

function distFiles(dist: string): string[] {
  if (!existsSync(dist)) return [];
  return readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dist, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .filter((file) => TEXT_IN_DIST.test(file))
    .sort();
}

export function scanFiles(root: string): Leak[] {
  const leaks: Leak[] = [];
  for (const file of repoFiles(root)) {
    const bytes = readFileSync(join(root, file));
    if (bytes.includes(0)) continue; // binary
    leaks.push(...findLeaks(bytes.toString('utf8'), file, { dist: false }));
  }
  const dist = join(root, 'dist');
  for (const file of distFiles(dist)) {
    leaks.push(...findLeaks(readFileSync(join(dist, file), 'utf8'), `dist/${file}`, { dist: true }));
  }
  return leaks;
}

export async function scanHistory(root: string): Promise<{ leaks: Leak[]; identities: string[] }> {
  const log = await run('git', ['-C', root, 'log', '--reverse', '--format=%H%x1f%an <%ae>%x1f%cn <%ce>']);
  const commits = log
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [hash = '', author = '', committer = ''] = line.split('\x1f');
      return { hash, author, committer };
    });
  const leaks: Leak[] = [];
  for (const commit of commits) {
    const message = await run('git', ['-C', root, 'log', '-1', '--format=%B', commit.hash]);
    leaks.push(...(await commitMessageLeaks(message, commit.hash.slice(0, 12))));
  }
  return { leaks, identities: identityProblems(commits.map((c) => ({ ...c, hash: c.hash.slice(0, 12) }))) };
}

if (import.meta.main) {
  const root = process.cwd();
  const problems: string[] = [];
  if (process.argv.includes('--files')) {
    problems.push(...scanFiles(root).map((l) => `${l.source}:${String(l.line)}: ${l.kind}`));
  }
  if (process.argv.includes('--history')) {
    const { leaks, identities } = await scanHistory(root);
    problems.push(...leaks.map((l) => `${l.source}${l.line > 0 ? `:${String(l.line)}` : ''}: ${l.kind}`));
    problems.push(...identities);
  }
  for (const problem of problems) console.error(problem);
  console.log(`${String(problems.length)} leaks`);
  if (problems.length > 0) process.exitCode = 1;
}
