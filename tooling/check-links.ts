// Link checker for the built site. Internal links (href, src, srcset, poster) must point at a
// file in dist, and #anchors at an id that exists. External URLs are only listed; checking them
// over the network is a separate, manual run (--external) so CI never depends on other servers.
// Usage: node tooling/check-links.ts dist [--external]
import { statSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join, posix, relative, sep } from 'node:path';
import { SITE_ORIGIN } from '../src/models/site.ts';

export interface BrokenLink {
  readonly page: string;
  readonly url: string;
}

export interface ExternalProblem {
  readonly url: string;
  readonly status: number | 'error';
}

const decode = (text: string): string =>
  text.replace(
    /&(quot|apos|lt|gt|amp);/g,
    (_, n: string) => ({ quot: '"', apos: "'", lt: '<', gt: '>', amp: '&' })[n] ?? '',
  );

function urlsIn(html: string): string[] {
  const urls: string[] = [];
  for (const match of html.matchAll(/\s(href|src|srcset|poster)="([^"]*)"/gi)) {
    const value = decode(match[2] ?? '');
    if ((match[1] ?? '').toLowerCase() === 'srcset') {
      for (const candidate of value.split(',')) {
        const url = candidate.trim().split(/\s+/)[0];
        if (url) urls.push(url);
      }
    } else {
      urls.push(value);
    }
  }
  return urls;
}

// fragment targets: any element's id, plus the old-style name on an <a>
const idsIn = (html: string): Set<string> =>
  new Set(
    [...html.matchAll(/\sid="([^"]*)"|<a\b[^>]*\sname="([^"]*)"/g)].map((m) => decode(m[1] ?? m[2] ?? '')),
  );

async function htmlPages(distDir: string): Promise<string[]> {
  const entries = await readdir(distDir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
    .map((entry) => relative(distDir, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort();
}

// a bad percent escape (as in /50%-off) can't name any file or id, so it's a broken link
function decoded(text: string): string | null {
  try {
    return decodeURIComponent(text);
  } catch (error) {
    if (error instanceof URIError) return null;
    throw error;
  }
}

// the dist file a site path is served from, the way GitHub Pages resolves it
function fileFor(distDir: string, sitePath: string): string | null {
  const path = decoded(sitePath)?.replace(/^\/+/, '');
  if (path === undefined) return null;
  const candidates = path === '' || path.endsWith('/') ? [`${path}index.html`] : [path, `${path}/index.html`];
  for (const candidate of candidates) {
    const normal = posix.normalize(candidate);
    if (normal.startsWith('..')) return null;
    // a folder isn't a page: Pages only serves files
    const stat = statSync(join(distDir, ...normal.split('/')), { throwIfNoEntry: false });
    if (stat?.isFile() === true && !normal.endsWith('/')) return normal;
  }
  return null;
}

export async function checkLinks(
  distDir: string,
): Promise<{ readonly broken: readonly BrokenLink[]; readonly external: readonly string[] }> {
  const pages = await htmlPages(distDir);
  const html = new Map<string, string>();
  for (const page of pages) html.set(page, await readFile(join(distDir, ...page.split('/')), 'utf8'));
  const ids = new Map([...html].map(([page, text]) => [page, idsIn(text)]));
  const siteHost = new URL(SITE_ORIGIN).host;

  const broken: BrokenLink[] = [];
  const external = new Set<string>();
  for (const [page, text] of html) {
    const pageUrl = new URL(`/${page}`, SITE_ORIGIN);
    for (const raw of urlsIn(text)) {
      if (/^(mailto|tel):/i.test(raw)) continue;
      const url = new URL(raw, pageUrl);
      if (url.host !== siteHost || !/^https?:$/.test(url.protocol)) {
        external.add(raw);
        continue;
      }
      const target = fileFor(distDir, url.pathname);
      const fragment = decoded(url.hash.slice(1));
      const fragmentOk =
        fragment === '' || (fragment !== null && target !== null && ids.get(target)?.has(fragment) === true);
      if (target === null || !fragmentOk) broken.push({ page, url: raw });
    }
  }
  broken.sort((a, b) => (a.page === b.page ? (a.url < b.url ? -1 : 1) : a.page < b.page ? -1 : 1));
  return { broken, external: [...external].sort() };
}

// GET each URL (redirects followed, 10 s timeout, one retry) and return the ones that fail
export async function checkExternal(
  urls: readonly string[],
  fetchImpl: typeof fetch = fetch,
): Promise<readonly ExternalProblem[]> {
  const problems: ExternalProblem[] = [];
  for (const url of urls) {
    let status: number | 'error' = 'error';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetchImpl(url, {
          method: 'GET',
          redirect: 'follow',
          signal: AbortSignal.timeout(10_000),
        });
        status = response.status;
        await response.body?.cancel();
        if (status >= 200 && status < 300) break;
      } catch {
        status = 'error';
      }
    }
    if (status === 'error' || status < 200 || status >= 300) problems.push({ url, status });
  }
  return problems;
}

if (import.meta.main) {
  const dir = process.argv[2] ?? 'dist';
  const { broken, external } = await checkLinks(dir);
  for (const link of broken) console.error(`broken: ${link.page} -> ${link.url}`);
  console.log(`${String(broken.length)} broken, ${String(external.length)} external`);
  for (const url of external) console.log(`  external: ${url}`);
  if (broken.length > 0) process.exitCode = 1;
  if (process.argv.includes('--external')) {
    const problems = await checkExternal(external);
    for (const problem of problems)
      console.error(`external problem: ${problem.url} (${String(problem.status)})`);
    console.log(`${String(problems.length)} external problems`);
    if (problems.length > 0) process.exitCode = 1;
  }
}
