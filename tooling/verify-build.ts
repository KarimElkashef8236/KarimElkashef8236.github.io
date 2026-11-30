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
import { BACKSLASH, SLASHES, decodedViews, escapeRegex, hasLocalPath } from './privacy-patterns.ts';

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

// .xml joins when a sitemap ships
const ALLOWED_EXTENSIONS = new Set([
  '.html', '.css', '.js', '.svg', '.txt', '.avif', '.webp', '.jpg', '.png', '.mp4', '.webm',
  '.vtt', '.woff2', '.ico', '.webmanifest', '.pdf',
]); // prettier-ignore
const TEXT_EXTENSIONS = new Set(['.html', '.css', '.js', '.svg', '.txt', '.vtt', '.webmanifest']);
// public addresses that may appear in the site (none yet)
const ALLOWED_EMAILS = new Set<string>();

const esc = escapeRegex;
const views = decodedViews;

interface Tag {
  readonly name: string;
  readonly attrs: ReadonlyMap<string, string | true>;
  // attributes holding a character reference this check can't decode
  readonly unreadable: readonly string[];
}

// Named references that decode to plain ASCII, the ones that could spell out a scheme. Any other
// named reference with a semicolon is reported as unreadable rather than guessed at.
const NAMED_REFERENCES: Readonly<Record<string, string>> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', Tab: '\t', NewLine: '\n',
  colon: ':', semi: ';', sol: '/', bsol: '\\', lpar: '(', rpar: ')', period: '.', comma: ',',
  excl: '!', quest: '?', num: '#', dollar: '$', percnt: '%', ast: '*', plus: '+', equals: '=',
  commat: '@', lsqb: '[', rsqb: ']', lcub: '{', rcub: '}', verbar: '|', Hat: '^', grave: '`',
  lowbar: '_', hyphen: '-', dash: '-',
}; // prettier-ignore

// Decodes an attribute value the way a browser does, all at once rather than repeatedly. It
// handles numeric references with or without the semicolon, named ones with it, and the four
// legacy names without it.
function decodeAttribute(raw: string): { readonly value: string; readonly readable: boolean } {
  let readable = true;
  const value = raw.replace(
    /&(?:#[xX]([0-9a-fA-F]+);?|#(\d+);?|([A-Za-z][A-Za-z0-9]*);|(amp|lt|gt|quot)(?![A-Za-z0-9=]))/g,
    (match, hex?: string, dec?: string, named?: string, legacy?: string) => {
      if (hex !== undefined || dec !== undefined) {
        const code = hex === undefined ? Number(dec) : Number.parseInt(hex, 16);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
      }
      const name = named ?? legacy ?? '';
      const decoded = Object.hasOwn(NAMED_REFERENCES, name) ? NAMED_REFERENCES[name] : undefined;
      if (decoded === undefined) readable = false;
      return decoded ?? match;
    },
  );
  return { value, readable };
}

// the only tag shape the build writes: double-quoted attribute values or bare names. No "<" in a
// name or a value, which keeps the match linear (and the renderer escapes "<" in values anyway).
const TAG = /<([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s=>/<]+(?:="[^"<]*")?)*)\s*\/?>/g;

// tags written any other way (unquoted or single-quoted values, attributes after a slash) can't
// be read reliably, so they count as problems instead of being skipped
function unparsedTags(html: string): number {
  const parsed = new Set([...html.matchAll(TAG)].map((match) => match.index));
  return [...html.matchAll(/<[a-zA-Z]/g)].filter((match) => !parsed.has(match.index)).length;
}

const startsWithScriptScheme = (value: string): boolean =>
  // browsers ignore whitespace and control characters inside a scheme
  [...value]
    .filter((ch) => (ch.codePointAt(0) ?? 0) > 0x20)
    .join('')
    .toLowerCase()
    .startsWith('javascript:');

// attributes whose value is a list (srcset candidates, ping URLs, an animation's values), where
// each part can be a URL of its own. Every other attribute is checked as one value, so prose
// with commas and colons in an alt, a title or a description isn't read as a list.
const LIST_ATTRIBUTES = new Set(['srcset', 'imagesrcset', 'ping', 'values', 'from', 'to', 'by']);
// attributes a browser reads as a URL; text such as an alt or a title that starts with
// "JavaScript:" is just text
const URL_ATTRIBUTES = new Set([
  'href', 'src', 'xlink:href', 'action', 'formaction', 'data', 'poster', 'cite', 'background',
]); // prettier-ignore
const isScriptUrl = (attribute: string, value: string): boolean => {
  const name = attribute.toLowerCase();
  if (LIST_ATTRIBUTES.has(name)) {
    return [value, ...value.split(/[,;]/), ...value.split(/\s+/)].some((part) =>
      startsWithScriptScheme(part.trim()),
    );
  }
  return URL_ATTRIBUTES.has(name) && startsWithScriptScheme(value.trim());
};

function tags(html: string, from = 0, to = html.length): Tag[] {
  const found: Tag[] = [];
  for (const match of html.slice(from, to).matchAll(TAG)) {
    const attrs = new Map<string, string | true>();
    const unreadable: string[] = [];
    for (const attr of (match[2] ?? '').matchAll(/([^\s=>/]+)(?:="([^"]*)")?/g)) {
      const name = (attr[1] ?? '').toLowerCase();
      if (attr[2] === undefined) {
        attrs.set(name, true);
        continue;
      }
      const decoded = decodeAttribute(attr[2]);
      if (!decoded.readable) unreadable.push(name);
      attrs.set(name, decoded.value);
    }
    found.push({ name: (match[1] ?? '').toLowerCase(), attrs, unreadable });
  }
  return found;
}

const relTokens = (tag: Tag): string[] => (attr(tag, 'rel') ?? '').toLowerCase().split(/\s+/).filter(Boolean);

const attr = (tag: Tag, name: string): string | undefined => {
  const value = tag.attrs.get(name);
  return typeof value === 'string' ? value : undefined;
};

const sha384 = (bytes: Uint8Array): string => `sha384-${createHash('sha384').update(bytes).digest('base64')}`;

// regular files, plus anything that is neither a file nor a folder (symlinks, junctions), which
// the checks can't see into but the Pages upload would follow
async function listFiles(dir: string): Promise<{ files: string[]; irregular: string[] }> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const path = (entry: (typeof entries)[number]): string =>
    relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/');
  return {
    files: entries
      .filter((entry) => entry.isFile())
      .map(path)
      .sort(),
    irregular: entries
      .filter((entry) => !entry.isFile() && !entry.isDirectory())
      .map(path)
      .sort(),
  };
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

  const { files, irregular } = await listFiles(distDir);
  for (const entry of irregular) report(entry, 'not a regular file or folder');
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
    if (hasLocalPath(text, { minifiedScript: ext === '.js' })) report(file, 'contains a local path');
    const seen = new Set<string>();
    for (const view of views(text)) {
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
  // the raw backstops can repeat what the tag checks already said
  return [...new Set(problems)];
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
  if (!html.startsWith(PAGE_START)) {
    report(file, 'must have the exact start: doctype, html lang, head, charset, then the CSP meta');
  }
  for (const element of ['html', 'head', 'body']) {
    const opened = html.match(new RegExp(`<${element}[\\s>]`, 'g'))?.length ?? 0;
    const closed = html.split(`</${element}>`).length - 1;
    if (opened !== 1 || closed !== 1)
      report(file, `must have exactly one <${element}> (found ${String(opened)})`);
  }
  if (html.includes('<!--')) report(file, 'has an HTML comment');
  const unparsed = unparsedTags(html);
  if (unparsed > 0) {
    report(
      file,
      `has ${String(unparsed)} tag(s) not written with double-quoted attributes, so they can't be checked`,
    );
  }
  // raw backstops for what the tag parser reads, in case a tag slips past it some other way
  // [^<>] keeps this linear: [^>] would rescan to the end from every "<" in a file without ">"
  if (/<[^<>]*[\s/"']on[a-z]+\s*=/i.test(html)) report(file, 'has an event handler attribute');
  if (/<script\b(?![^<>]*\ssrc\s*=)[^<>]*>/i.test(html)) report(file, 'has an inline <script>');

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
  for (const tag of head) {
    const problem = headProblem(tag);
    if (problem) report(file, problem);
  }
  if (/<style[\s>]/i.test(html)) report(file, 'has a <style> element');

  const all = tags(html);
  let stylesheets = 0;
  const scriptsHere = new Set<string>();
  for (const tag of all) {
    // a refresh redirect or a <base> would change where the page sends people, wherever it sits
    const httpEquiv = attr(tag, 'http-equiv');
    if (tag.name === 'meta' && httpEquiv !== undefined && httpEquiv !== 'Content-Security-Policy') {
      report(file, `has <meta http-equiv="${httpEquiv}">`);
    }
    if (tag.name === 'base') report(file, 'has a <base> element');
    for (const name of tag.unreadable) {
      report(file, `<${tag.name}> ${name} holds a character reference this check can't read`);
    }
    for (const [name, value] of tag.attrs) {
      if (name === 'style') report(file, `<${tag.name}> has a style attribute`);
      if (/^on[a-z]+$/.test(name)) report(file, `<${tag.name}> has an event handler attribute (${name})`);
      if (typeof value === 'string' && isScriptUrl(name, value)) report(file, 'has a javascript: URL');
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
    if (tag.name === 'link' && relTokens(tag).includes('stylesheet')) {
      stylesheets += 1;
      checkIntegrity(file, tag, attr(tag, 'href') ?? '', bytes, report);
    }
    if (tag.name === 'a') {
      const href = attr(tag, 'href') ?? '';
      const rel = relTokens(tag);
      if (isExternal(href) && !(rel.includes('noopener') && rel.includes('noreferrer'))) {
        report(file, `external link to ${href} needs rel="noopener noreferrer"`);
      }
    }
  }
  if (stylesheets < 1 || stylesheets > 2) {
    report(file, `links ${String(stylesheets)} stylesheets; one or two are allowed`);
  }
}

// every page starts exactly like this, so nothing can come before the CSP takes effect
const PAGE_START = `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"/><meta http-equiv="Content-Security-Policy" content="${SITE_CSP}"/>`;

// What <head> may hold: anything else (a redirect, a <base>, a prefetch of another site, a
// tracking tag) has to be added here on purpose.
const HEAD_ELEMENTS = new Set(['meta', 'title', 'link', 'script']);
const META_NAMES = new Set(['referrer', 'viewport', 'description', 'robots', 'theme-color', 'color-scheme']);
const LINK_RELS = new Set(['canonical', 'icon', 'stylesheet', 'manifest', 'preload', 'apple-touch-icon']);

function headProblem(tag: Tag): string | null {
  if (!HEAD_ELEMENTS.has(tag.name)) return `<head> holds an unexpected <${tag.name}> element`;
  if (tag.name === 'meta') {
    const name = attr(tag, 'name');
    const known =
      attr(tag, 'charset') !== undefined ||
      attr(tag, 'http-equiv') === 'Content-Security-Policy' ||
      (name !== undefined && META_NAMES.has(name.toLowerCase()));
    if (!known && attr(tag, 'http-equiv') === undefined) {
      return `<head> holds an unexpected meta name="${name ?? ''}"`;
    }
  }
  if (tag.name === 'link' && !relTokens(tag).every((value) => LINK_RELS.has(value))) {
    return `<head> holds a link with an unexpected rel="${attr(tag, 'rel') ?? ''}"`;
  }
  return null;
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

// The elements an icon or a simple illustration needs, by local name in any namespace. Anything
// else (script, embedded documents, animation, filters that load images, metadata) fails until
// it's reviewed and added here.
const SVG_ELEMENTS = new Set([
  'svg', 'g', 'defs', 'symbol', 'use', 'title', 'desc', 'path', 'rect', 'circle', 'ellipse', 'line',
  'polyline', 'polygon', 'text', 'tspan', 'lineargradient', 'radialgradient', 'stop', 'clippath',
  'mask', 'pattern', 'marker',
]); // prettier-ignore
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink';

// Every pattern here is linear: no [^x]* that has to find a closing x, which would rescan to the
// end of the file from every start in a file that never closes it.
function checkSvg(file: string, svg: string, report: (file: string, problem: string) => void): void {
  if (svg.includes('<!--')) report(file, 'has a comment');
  if (/<!(DOCTYPE|ENTITY)/i.test(svg)) report(file, 'has a DTD (DOCTYPE or ENTITY)');
  if (/@import/i.test(svg)) report(file, 'has an @import');
  if (/javascript\s*:/i.test(svg)) report(file, 'has a javascript: URL');
  if (/\son[a-z]+\s*=/i.test(svg)) report(file, 'has an event handler attribute');
  // character references and CSS escapes could hide anything the other checks look for
  if (/&[#A-Za-z]/.test(svg)) report(file, 'has a character reference');
  if (svg.includes(BACKSLASH)) report(file, 'has a backslash (a CSS escape could hide a URL)');
  if (/\sstyle\s*=/i.test(svg)) report(file, 'has a style attribute');
  if (/\ssrc\s*=/i.test(svg)) report(file, 'has a src attribute');
  if (/image-set\s*\(/i.test(svg)) report(file, 'has an image-set()');
  for (const match of svg.matchAll(/<\s*(?:[A-Za-z_][\w.-]*:)?([A-Za-z_][\w.-]*)/g)) {
    const local = (match[1] ?? '').toLowerCase();
    if (!SVG_ELEMENTS.has(local)) report(file, `has a <${local}> element, which isn't on the allowed list`);
  }
  for (const match of svg.matchAll(/\sxmlns\s*=\s*(\S*)/g)) {
    if (!(match[1] ?? '').startsWith(`"${SVG_NAMESPACE}"`)) report(file, 'has a namespace other than SVG');
  }
  for (const match of svg.matchAll(/\sxmlns:([^\s=]+)\s*=\s*(\S*)/g)) {
    if (match[1] !== 'xlink') report(file, `has an editor namespace (${match[1] ?? ''})`);
    else if (!(match[2] ?? '').startsWith(`"${XLINK_NAMESPACE}"`))
      report(file, 'has a wrong xlink namespace');
  }
  for (const match of svg.matchAll(/\s(?:[\w-]+:)?href\s*=\s*(["']?)/gi)) {
    if (match[1] !== '"') report(file, "has an href that isn't double-quoted");
  }
  // the closing quote is optional, so a value that never closes is still read, in one pass
  for (const match of svg.matchAll(/\s(?:[\w-]+:)?href\s*=\s*"([^"]*)"?|url\(\s*['"]?([^'")]*)/gi)) {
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
