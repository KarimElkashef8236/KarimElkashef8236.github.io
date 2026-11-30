// Checks a built dist before it ships: only expected file types, the exact CSP in the right
// place, nothing inline, SRI that matches, safe external links, no local paths or machine
// details, nothing loaded without integrity, and the size budgets. Zero dependencies.
// Usage: node tooling/verify-build.ts dist
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import os from 'node:os';
import { join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { SITE_CSP } from '../src/controllers/site/csp.ts';
import { SITE_ORIGIN } from '../src/models/site.ts';

export interface MachineDetails {
  readonly hostname: string;
  readonly username: string;
  readonly homedir: string;
  readonly cwd: string;
}

// kB = 1000 bytes. Raising one is its own commit with the byte delta in the message.
export const BUDGETS = {
  jsGzipBytes: 15_000,
  cssGzipBytes: 25_000,
  htmlBytes: 30_000,
  fileBytes: 8_000_000,
  distBytes: 150_000_000,
};

export interface VerifyOptions {
  readonly machine?: MachineDetails;
  readonly budgets?: Partial<typeof BUDGETS>;
}

const ALLOWED_EXTENSIONS = new Set([
  '.html', '.css', '.js', '.svg', '.txt', '.xml', '.avif', '.webp', '.jpg', '.png', '.mp4', '.webm',
  '.vtt', '.woff2', '.ico', '.webmanifest', '.pdf',
]); // prettier-ignore
const TEXT_EXTENSIONS = new Set(['.html', '.css', '.js', '.svg', '.txt', '.xml', '.vtt', '.webmanifest']);
// public addresses that may appear in the site (none yet)
const ALLOWED_EMAILS = new Set<string>();

const BACKSLASH = String.fromCharCode(92);
const esc = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Local path shapes, written as regex source built from parts so this file holds none of them.
const SLASHES = `[/${esc(BACKSLASH)}]`;
const LOCAL_PATH_PATTERNS: readonly RegExp[] = [
  new RegExp(`(?<![A-Za-z0-9+.-])[A-Za-z]:${SLASHES}`), // drive letter
  new RegExp(`${esc(BACKSLASH.repeat(2))}[A-Za-z0-9.-]+${esc(BACKSLASH)}`), // network share
  new RegExp(`${SLASHES}(?:Users|home)${SLASHES}`), // home folders
  new RegExp(`/[A-Za-z]/${'Users'}/`), // shell drive mount
  new RegExp(`/${'mnt'}/[a-z]/`), // wsl mount
  new RegExp(esc(['%', 'USERPROFILE', '%'].join('')), 'i'),
  new RegExp(['App', 'Data'].join(''), 'i'),
  new RegExp(`${'file'}:${'/'.repeat(2)}`, 'i'),
];

const decodeHtml = (text: string): string =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(
      /&(quot|apos|lt|gt|amp);/g,
      (_, name: string) => ({ quot: '"', apos: "'", lt: '<', gt: '>', amp: '&' })[name] ?? '',
    );
const decodePercent = (text: string): string =>
  text.replace(/%([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
const decodeEscapes = (text: string): string =>
  text
    .replace(/\\u([0-9a-f]{4})/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/\\x([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/\\\//g, '/')
    .replace(/\\\\/g, BACKSLASH);
const views = (text: string): string[] => [text, decodeHtml(text), decodePercent(text), decodeEscapes(text)];

interface Tag {
  readonly name: string;
  readonly attrs: ReadonlyMap<string, string | true>;
}

function tags(html: string, from = 0, to = html.length): Tag[] {
  const found: Tag[] = [];
  for (const match of html
    .slice(from, to)
    .matchAll(/<([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*\/?>/g)) {
    const attrs = new Map<string, string | true>();
    for (const attr of (match[2] ?? '').matchAll(/([^\s=>/]+)(?:="([^"]*)")?/g)) {
      attrs.set((attr[1] ?? '').toLowerCase(), attr[2] === undefined ? true : decodeHtml(attr[2]));
    }
    found.push({ name: (match[1] ?? '').toLowerCase(), attrs });
  }
  return found;
}

const attr = (tag: Tag, name: string): string | undefined => {
  const value = tag.attrs.get(name);
  return typeof value === 'string' ? value : undefined;
};

const sha384 = (bytes: Uint8Array): string => `sha384-${createHash('sha384').update(bytes).digest('base64')}`;

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort();
}

const extension = (path: string): string => {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot).toLowerCase() : '';
};

function machinePatterns(machine: MachineDetails): { kind: string; pattern: RegExp }[] {
  const both = (path: string): string =>
    [path, path.replaceAll('/', BACKSLASH), path.replaceAll(BACKSLASH, '/')].map(esc).join('|');
  const long = (value: string): boolean => value.length >= 4;
  return [
    long(machine.hostname) && {
      kind: 'host name',
      pattern: new RegExp(`\\b${esc(machine.hostname)}\\b`, 'i'),
    },
    // the user name only counts as a path segment: it can be an ordinary word, or part of a name
    long(machine.username) && {
      kind: 'user name',
      pattern: new RegExp(`${SLASHES}${esc(machine.username)}(?:${SLASHES}|$)`, 'i'),
    },
    long(machine.homedir) && { kind: 'home folder', pattern: new RegExp(both(machine.homedir), 'i') },
    long(machine.cwd) && { kind: 'working folder', pattern: new RegExp(both(machine.cwd), 'i') },
  ].filter((entry): entry is { kind: string; pattern: RegExp } => entry !== false);
}

const currentMachine = (): MachineDetails => ({
  hostname: os.hostname(),
  username: os.userInfo().username,
  homedir: os.homedir(),
  cwd: process.cwd(),
});

const siteHost = new URL(SITE_ORIGIN).host;
const isExternal = (href: string): boolean => {
  if (href.startsWith('//')) return true;
  if (!/^https?:/i.test(href)) return false;
  try {
    return new URL(href).host !== siteHost;
  } catch {
    return true;
  }
};

export async function verifyBuild(distDir: string, options: VerifyOptions = {}): Promise<string[]> {
  const budgets = { ...BUDGETS, ...options.budgets };
  const machine = machinePatterns(options.machine ?? currentMachine());
  const problems: string[] = [];
  const report = (file: string, problem: string): void => {
    problems.push(`${file}: ${problem}`);
  };

  const files = await listFiles(distDir);
  const bytes = new Map<string, Buffer>();
  for (const file of files) bytes.set(file, await readFile(join(distDir, ...file.split('/'))));

  let distTotal = 0;
  let jsGzip = 0;
  let cssGzip = 0;
  const loadedScripts = new Map<string, number>();

  for (const file of files) {
    const data = bytes.get(file) ?? Buffer.alloc(0);
    const ext = extension(file);
    distTotal += data.length;

    if (file.split('/').some((part) => part.startsWith('.'))) report(file, 'dotfile or dot folder');
    if (!ALLOWED_EXTENSIONS.has(ext)) report(file, 'not an allowed file type');
    if (data.length === 0) report(file, 'empty file');
    if (data.length > budgets.fileBytes)
      report(file, `over the per-file budget (${String(budgets.fileBytes)} bytes)`);
    if (!TEXT_EXTENSIONS.has(ext)) continue;

    const text = data.toString('utf8');
    const seen = new Set<string>();
    for (const view of views(text)) {
      if (!seen.has('path') && LOCAL_PATH_PATTERNS.some((pattern) => pattern.test(view))) {
        seen.add('path');
        report(file, 'contains a local path');
      }
      for (const { kind, pattern } of machine) {
        if (!seen.has(kind) && pattern.test(view)) {
          seen.add(kind);
          report(file, `contains this machine's ${kind}`);
        }
      }
    }
    for (const match of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
      if (!ALLOWED_EMAILS.has(match[0].toLowerCase())) {
        report(file, 'contains an email address that is not on the allowlist');
        break;
      }
    }
    if (/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) report(file, 'contains a build timestamp');
    if (/source\s*Mapping\s*URL/i.test(text)) report(file, 'has a source map reference');

    if (ext === '.js') {
      jsGzip += gzipSync(data).length;
      if (/\blocalhost\b/.test(text)) report(file, 'mentions localhost');
      if (text.includes('127.0.0.1')) report(file, 'mentions 127.0.0.1');
      if (/\beval\s*\(/.test(text)) report(file, 'calls eval(');
      if (/(?:^|[^.\w$])import\s*(?:\(|[{*"'`]|[\w$]+\s*(?:,|from\b))/.test(text)) {
        report(file, 'imports another file; every script must be a single file loaded with SRI');
      }
    }
    if (ext === '.css') cssGzip += gzipSync(data).length;
    if (ext === '.svg') checkSvg(file, text, report);
    if (ext === '.html') checkHtml(file, text, bytes, loadedScripts, report, budgets.htmlBytes);
  }

  for (const file of files.filter((f) => extension(f) === '.js')) {
    if (!loadedScripts.has(file)) report(file, 'no page loads it with a module script and SRI');
  }
  if (jsGzip > budgets.jsGzipBytes) {
    problems.push(
      `dist: over the JS budget (${String(jsGzip)} of ${String(budgets.jsGzipBytes)} bytes gzipped)`,
    );
  }
  if (cssGzip > budgets.cssGzipBytes) {
    problems.push(
      `dist: over the CSS budget (${String(cssGzip)} of ${String(budgets.cssGzipBytes)} bytes gzipped)`,
    );
  }
  if (distTotal > budgets.distBytes) {
    problems.push(`dist: over the total budget (${String(distTotal)} of ${String(budgets.distBytes)} bytes)`);
  }
  return problems;
}

function checkHtml(
  file: string,
  html: string,
  bytes: ReadonlyMap<string, Buffer>,
  loadedScripts: Map<string, number>,
  report: (file: string, problem: string) => void,
  htmlBudget: number,
): void {
  if (Buffer.byteLength(html) > htmlBudget)
    report(file, `over the HTML budget (${String(htmlBudget)} bytes)`);
  if (!html.startsWith('<!doctype html>')) report(file, 'must start with <!doctype html>');
  if (html.includes('<!--')) report(file, 'has an HTML comment');
  if (views(html).some((view) => /javascript\s*:/i.test(view))) report(file, 'has a javascript: URL');

  const headStart = html.indexOf('<head>');
  const headEnd = html.indexOf('</head>');
  const head = headStart >= 0 && headEnd > headStart ? tags(html, headStart + 6, headEnd) : [];
  const [first, second] = head;
  if (!(first?.name === 'meta' && attr(first, 'charset') === 'utf-8')) {
    report(file, 'the first element in <head> must be <meta charset="utf-8">');
  }
  if (!(second?.name === 'meta' && attr(second, 'http-equiv') === 'Content-Security-Policy')) {
    report(file, 'the CSP meta must be the second element in <head>');
  } else if (attr(second, 'content') !== SITE_CSP) {
    report(file, 'the CSP differs from the reviewed policy');
  }
  if (
    !head.some(
      (t) => t.name === 'meta' && attr(t, 'name') === 'referrer' && attr(t, 'content') === 'no-referrer',
    )
  ) {
    report(file, 'missing <meta name="referrer" content="no-referrer">');
  }
  if (head.some((t) => t.name === 'meta' && attr(t, 'name')?.toLowerCase() === 'generator')) {
    report(file, 'has a generator meta tag');
  }
  if (/<style[\s>]/i.test(html)) report(file, 'has a <style> element');

  const all = tags(html);
  let stylesheets = 0;
  const scriptsHere = new Set<string>();
  for (const tag of all) {
    for (const name of tag.attrs.keys()) {
      if (name === 'style') report(file, `<${tag.name}> has a style attribute`);
      if (/^on[a-z]+$/.test(name)) report(file, `<${tag.name}> has an event handler attribute (${name})`);
    }
    if (tag.name === 'script') {
      const src = attr(tag, 'src');
      if (src === undefined) {
        report(file, 'has an inline <script>');
        continue;
      }
      const target = checkIntegrity(file, tag, src, bytes, report);
      if (target && attr(tag, 'type') === 'module') {
        if (scriptsHere.has(target)) report(file, `loads ${target} twice`);
        scriptsHere.add(target);
        loadedScripts.set(target, (loadedScripts.get(target) ?? 0) + 1);
      }
    }
    if (tag.name === 'link' && attr(tag, 'rel') === 'stylesheet') {
      stylesheets += 1;
      checkIntegrity(file, tag, attr(tag, 'href') ?? '', bytes, report);
    }
    if (tag.name === 'a') {
      const href = attr(tag, 'href') ?? '';
      const rel = (attr(tag, 'rel') ?? '').split(/\s+/);
      if (isExternal(href) && !(rel.includes('noopener') && rel.includes('noreferrer'))) {
        report(file, `external link to ${href} needs rel="noopener noreferrer"`);
      }
    }
  }
  if (stylesheets < 1 || stylesheets > 2) {
    report(file, `links ${String(stylesheets)} stylesheets; one or two are allowed`);
  }
}

// returns the dist path the tag points at when its integrity matches
function checkIntegrity(
  file: string,
  tag: Tag,
  url: string,
  bytes: ReadonlyMap<string, Buffer>,
  report: (file: string, problem: string) => void,
): string | null {
  const target = url.startsWith('/') && !url.startsWith('//') ? url.slice(1) : null;
  const data = target === null ? undefined : bytes.get(target);
  if (target === null || data === undefined) {
    report(file, `<${tag.name}> points at ${url}, which isn't a file in dist`);
    return null;
  }
  const integrity = attr(tag, 'integrity');
  if (integrity === undefined) {
    report(file, `<${tag.name}> for ${url} has no integrity attribute`);
    return null;
  }
  if (integrity !== sha384(data)) {
    report(file, `<${tag.name}> for ${url} has an integrity hash that doesn't match the file`);
    return null;
  }
  return target;
}

function checkSvg(file: string, svg: string, report: (file: string, problem: string) => void): void {
  if (/<script[\s>]/i.test(svg)) report(file, 'has a <script> element');
  if (/\son[a-z]+\s*=/i.test(svg)) report(file, 'has an event handler attribute');
  if (/javascript\s*:/i.test(svg)) report(file, 'has a javascript: URL');
  if (svg.includes('<!--')) report(file, 'has a comment');
  if (/<metadata[\s>]/i.test(svg)) report(file, 'has metadata');
  if (/<foreignObject[\s>]/i.test(svg) || /<!(DOCTYPE|ENTITY)/i.test(svg))
    report(file, 'has a foreign object or DTD');
  for (const match of svg.matchAll(/\sxmlns:([a-z]+)\s*=/gi)) {
    if (match[1]?.toLowerCase() !== 'xlink') report(file, `has an editor namespace (${match[1] ?? ''})`);
  }
  for (const match of svg.matchAll(/\s(?:xlink:)?href\s*=\s*"([^"]*)"|url\(\s*['"]?([^'")]*)/gi)) {
    const value = (match[1] ?? match[2] ?? '').trim();
    if (!value.startsWith('#')) report(file, 'has an external reference');
  }
}

if (import.meta.main) {
  const dir = process.argv[2] ?? 'dist';
  const problems = await verifyBuild(dir);
  for (const problem of problems) console.error(problem);
  console.log(`${String(problems.length)} problems`);
  if (problems.length > 0) process.exitCode = 1;
}
