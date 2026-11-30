import { createHash, randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SITE_CSP } from '../../src/controllers/site/csp.ts';
import {
  HIDDEN_SCRIPT_URLS,
  HOSTILE_SVGS,
  LOCAL_PATHS,
  MINIFIED_REGEX_KEY,
  SCRIPT_URL,
  SOURCE_MAP_COMMENT,
  WEB_HOME_URLS,
} from '../support/tripwires.ts';
import { verifyBuild, type MachineDetails } from '../../tooling/verify-build.ts';

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const sri = (text: string | Buffer): string => `sha384-${createHash('sha384').update(text).digest('base64')}`;

const JS = 'document.documentElement.dataset.js="on";';
const CSS = 'p{margin:0}';
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16"/></svg>\n';

interface PageParts {
  readonly csp?: string;
  readonly headStart?: string;
  readonly head?: string;
  readonly body?: string;
  readonly doctype?: string;
  readonly script?: string;
  readonly stylesheet?: string;
}

const page = (parts: PageParts = {}): string =>
  [
    parts.doctype ?? '<!doctype html>',
    '\n<html lang="en"><head>',
    parts.headStart ??
      `<meta charset="utf-8"/><meta http-equiv="Content-Security-Policy" content="${parts.csp ?? SITE_CSP}"/><meta name="referrer" content="no-referrer"/>`,
    '<title>Test</title>',
    parts.stylesheet ?? `<link rel="stylesheet" href="/assets/site-a1.css" integrity="${sri(CSS)}"/>`,
    parts.script ?? `<script type="module" src="/assets/app-b2.js" integrity="${sri(JS)}"></script>`,
    parts.head ?? '',
    '</head><body><main><h1>Test</h1>',
    parts.body ?? '<p>Hello <a href="https://example.com/" rel="noopener noreferrer">there</a>.</p>',
    '</main></body></html>\n',
  ].join('');

// a dist that passes every check; each test then breaks one thing
async function dist(files: Record<string, string | Buffer> = {}): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dist-'));
  dirs.push(dir);
  const all: Record<string, string | Buffer> = {
    'index.html': page(),
    '404.html': page({ body: '<p>Not here. <a href="/">Home</a></p>' }),
    'assets/app-b2.js': JS,
    'assets/site-a1.css': CSS,
    'favicon.svg': SVG,
    ...files,
  };
  for (const [path, contents] of Object.entries(all)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), contents);
  }
  return dir;
}

const machine: MachineDetails = {
  hostname: 'buildbox7',
  username: 'builder',
  homedir: ['', 'srv', 'builder'].join('/'),
  cwd: ['', 'srv', 'work', 'portfolio'].join('/'),
};
const check = async (dir: string): Promise<string> => (await verifyBuild(dir, { machine })).join('\n');

describe('verifyBuild', () => {
  it('passes a clean dist', async () => {
    expect(await verifyBuild(await dist(), { machine })).toEqual([]);
  });

  describe('files', () => {
    it.each([
      ['a source map', 'assets/app-b2.js.map', '{}', 'not an allowed file type'],
      ['a dotfile', '.env', 'x=1', 'dotfile'],
      ['the bundler manifest', '.vite/manifest.json', '{}', 'dotfile'],
      ['an unknown file type', 'notes.ts', 'x', 'not an allowed file type'],
      ['an empty file', 'robots.txt', '', 'empty'],
    ])('%s fails', async (_name, path, contents, problem) => {
      expect(await check(await dist({ [path]: contents }))).toContain(problem);
    });

    it('an unreferenced script fails', async () => {
      expect(await check(await dist({ 'assets/lazy-c3.js': 'x()' }))).toContain(
        'assets/lazy-c3.js: no page loads it',
      );
    });

    it('a script that imports another file fails', async () => {
      const js = 'import("./lazy-c3.js").then(m=>m.go());';
      const files = { 'assets/app-b2.js': js, 'index.html': page({ script: scriptTag(js) }) };
      expect(await check(await dist({ ...files, '404.html': page({ script: scriptTag(js) }) }))).toContain(
        'imports another file',
      );
    });
  });

  describe('html', () => {
    it.each([
      ['an inline script', { body: '<script>go()</script>' }, 'inline <script>'],
      ['a style element', { body: '<style>p{}</style>' }, '<style>'],
      ['a style attribute', { body: '<p style="color:red">x</p>' }, 'style attribute'],
      ['an event attribute', { body: '<p onclick="go()">x</p>' }, 'event handler attribute'],
      ['a script URL', { body: `<a href="${SCRIPT_URL}">x</a>` }, 'javascript: URL'],
      ['a CSP that differs', { csp: "default-src 'self'" }, 'CSP'],
      [
        'a CSP that is not second',
        {
          headStart: `<meta charset="utf-8"/><meta name="referrer" content="no-referrer"/><meta http-equiv="Content-Security-Policy" content="${SITE_CSP}"/>`,
        },
        'CSP',
      ],
      [
        'charset that is not first',
        {
          headStart: `<meta http-equiv="Content-Security-Policy" content="${SITE_CSP}"/><meta charset="utf-8"/><meta name="referrer" content="no-referrer"/>`,
        },
        'charset',
      ],
      [
        'no referrer policy',
        {
          headStart: `<meta charset="utf-8"/><meta http-equiv="Content-Security-Policy" content="${SITE_CSP}"/>`,
        },
        'referrer',
      ],
      ['a missing doctype', { doctype: '' }, 'doctype'],
      ['an HTML comment', { body: '<!-- built by me -->' }, 'HTML comment'],
      ['a generator tag', { head: '<meta name="generator" content="x"/>' }, 'generator'],
      [
        'an external link without rel',
        { body: '<a href="https://example.com/">x</a>' },
        'noopener noreferrer',
      ],
      [
        'an external link with only noopener',
        { body: '<a href="https://example.com/" rel="noopener">x</a>' },
        'noopener noreferrer',
      ],
      [
        'a protocol-relative link without rel',
        { body: '<a href="//example.com/">x</a>' },
        'noopener noreferrer',
      ],
      [
        'a script without integrity',
        { script: '<script type="module" src="/assets/app-b2.js"></script>' },
        'integrity',
      ],
      [
        'a script with the wrong integrity',
        { script: `<script type="module" src="/assets/app-b2.js" integrity="${sri('other')}"></script>` },
        'integrity',
      ],
      [
        'a stylesheet without integrity',
        { stylesheet: '<link rel="stylesheet" href="/assets/site-a1.css"/>' },
        'integrity',
      ],
      [
        'three stylesheets',
        {
          head: `<link rel="stylesheet" href="/assets/site-a1.css" integrity="${sri(CSS)}"/><link rel="stylesheet" href="/assets/site-a1.css" integrity="${sri(CSS)}"/>`,
        },
        'stylesheets',
      ],
      ['a build timestamp', { body: '<p>Built 2026-11-30T12:34:56Z</p>' }, 'timestamp'],
      ['an email address', { body: `<p>${['someone', 'example.com'].join('@')}</p>` }, 'email address'],
    ])('%s fails', async (_name, parts: PageParts, problem) => {
      expect(await check(await dist({ 'index.html': page(parts) }))).toContain(problem);
    });

    it('an internal link needs no rel', async () => {
      expect(
        await check(
          await dist({
            'index.html': page({ body: '<a href="https://karimelkashef8236.github.io/x/">x</a>' }),
          }),
        ),
      ).toBe('');
    });

    // tags written in ways the attribute parser doesn't read must fail, not slip through
    it.each([
      ['an unquoted event attribute', '<img src=x onerror=go()>'],
      ['a single-quoted external link', "<a href='https://example.com/'>x</a>"],
      ['an unquoted external link', '<a href=https://example.com/>x</a>'],
      ['an event attribute after a slash', '<img src="/favicon.svg" alt=""/onerror="go()"/>'],
    ])('%s fails', async (_name, body) => {
      expect(await check(await dist({ 'index.html': page({ body }) }))).not.toBe('');
    });

    it('prose and ordinary links that only look suspicious pass', async () => {
      const body =
        '<p>Languages: TypeScript, JavaScript: daily since 2022.</p>' +
        '<p><a href="https://example.com/guide/start" rel="noopener noreferrer">guide</a></p>';
      expect(await check(await dist({ 'index.html': page({ body }) }))).toBe('');
    });
  });

  describe('privacy', () => {
    it.each(Object.entries(LOCAL_PATHS))('a %s fails, without echoing it', async (_kind, path) => {
      const found = await check(await dist({ 'index.html': page({ body: `<p>${path}</p>` }) }));
      expect(found).toContain('index.html: ');
      expect(found).toContain('local path');
      expect(found).not.toContain(path);
    });

    it.each(WEB_HOME_URLS)('a home folder in the path of a web address fails', async (href) => {
      const body = `<p><a href="${href}" rel="noopener noreferrer">x</a></p>`;
      expect(await check(await dist({ 'index.html': page({ body }) }))).toContain('local path');
    });

    it('a drive letter after a comma fails in a page but not in minified script', async () => {
      const drive = LOCAL_PATHS['drive path, forward slashes'] ?? '';
      expect(await check(await dist({ 'index.html': page({ body: `<p>a,${drive}</p>` }) }))).toContain(
        'local path',
      );
      const js = MINIFIED_REGEX_KEY;
      const files = { 'assets/app-b2.js': js, 'index.html': page({ script: scriptTag(js) }) };
      expect(await check(await dist({ ...files, '404.html': page({ script: scriptTag(js) }) }))).toBe('');
    });

    it('a local path in a stylesheet or script fails too', async () => {
      const path = LOCAL_PATHS['unix home'] ?? '';
      const css = `p{background:url(${path}/x.png)}`;
      expect(
        await check(
          await dist({
            'assets/site-a1.css': css,
            'index.html': page({ stylesheet: linkTag(css) }),
            '404.html': page({ stylesheet: linkTag(css) }),
          }),
        ),
      ).toContain('assets/site-a1.css: ');
    });

    it.each([
      ['host name', 'Built on BUILDBOX7 today'],
      ['user name', `files in ${['', 'x', 'builder', 'y'].join('/')}`],
      ['home folder', `${machine.homedir}/site`],
      ['working folder', machine.cwd.replaceAll('/', String.fromCodePoint(0x5c))],
    ])("this machine's %s fails, without echoing it", async (kind, text) => {
      const found = await check(await dist({ 'index.html': page({ body: `<p>${text}</p>` }) }));
      expect(found).toContain(`this machine's ${kind}`);
      expect(found).not.toContain(text);
    });

    it('the user name on its own, as an ordinary word, is fine', async () => {
      expect(await check(await dist({ 'index.html': page({ body: '<p>A builder of things.</p>' }) }))).toBe(
        '',
      );
    });
  });

  describe('scripts', () => {
    it.each([
      ['localhost', 'fetch("http://localhost:3000")'],
      ['127.0.0.1', 'fetch("http://127.0.0.1:3000")'],
      ['eval(', 'eval("1")'],
      ['source map', `x();\n${SOURCE_MAP_COMMENT}`],
    ])('%s in a script fails', async (problem, js) => {
      const files = { 'assets/app-b2.js': js, 'index.html': page({ script: scriptTag(js) }) };
      expect(await check(await dist({ ...files, '404.html': page({ script: scriptTag(js) }) }))).toContain(
        problem,
      );
    });
  });

  describe('svg', () => {
    it.each([
      ['a script', '<script>'],
      ['an event attribute', 'event handler'],
      ['an external reference', 'external reference'],
      ['a comment', 'comment'],
      ['metadata', 'metadata'],
      ['an editor namespace', 'namespace'],
      ['a script URL link', 'javascript:'],
      ['a foreign object', '<foreignobject>'],
      ['a doctype', 'DTD'],
      ['an entity', 'DTD'],
      ['a namespaced script', '<script>'],
      ['a single-quoted encoded href', "isn't double-quoted"],
      ['an imported stylesheet', '@import'],
      ['a character reference in text', 'character reference'],
      ['a style element', '<style>'],
      ['a style attribute', 'style attribute'],
      ['a src attribute', 'src attribute'],
      ['an image set', 'image-set'],
      ['a CSS escape', 'backslash'],
      ['another default namespace', 'namespace'],
      ['a wrong xlink namespace', 'xlink namespace'],
      ['an element off the list', '<feimage>'],
    ])('%s fails', async (name, problem) => {
      expect(await check(await dist({ 'favicon.svg': HOSTILE_SVGS[name] ?? '' }))).toContain(problem);
    });

    it('every hostile SVG fixture is covered', () => {
      expect(Object.keys(HOSTILE_SVGS)).toHaveLength(22);
    });

    it('a plain icon with shapes, a gradient and a local reference passes', async () => {
      const icon =
        '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 16 16">' +
        '<title>Icon</title><defs><linearGradient id="g"><stop offset="0" stop-color="#000"/></linearGradient></defs>' +
        '<g><path d="M0 0h16v16H0z" fill="url(#g)"/><circle cx="8" cy="8" r="4"/><use href="#g"/></g></svg>\n';
      expect(await check(await dist({ 'favicon.svg': icon }))).toBe('');
    });
  });

  describe('speed', () => {
    it.each([
      ['unclosed tags', '<'.repeat(100_000)],
      ['unclosed script tags', '<script '.repeat(20_000)],
      ['unclosed tags with an attribute', '<a b'.repeat(25_000)],
    ])('a file full of %s is still checked quickly', async (_name, flood) => {
      const files = {
        'favicon.svg': `<svg xmlns="http://www.w3.org/2000/svg">${flood}</svg>`,
        'index.html': page({ body: `<p>${flood}</p>` }),
      };
      const dir = await dist(files);
      const started = performance.now();
      await check(dir);
      expect(performance.now() - started).toBeLessThan(2000);
    });
  });

  describe('hidden script URLs', () => {
    it.each(Object.entries(HIDDEN_SCRIPT_URLS))('%s in an href fails', async (_name, href) => {
      const body = `<a href="${href}">x</a>`;
      expect(await check(await dist({ 'index.html': page({ body }) }))).toContain('javascript: URL');
    });

    it('a script URL inside a list value fails', async () => {
      const body = `<img src="/favicon.svg" srcset="/favicon.svg 1x, ${SCRIPT_URL} 2x" alt=""/>`;
      expect(await check(await dist({ 'index.html': page({ body }) }))).toContain('javascript: URL');
    });

    it('a script URL among ping URLs fails', async () => {
      const body = `<a href="/" ping="/count ${SCRIPT_URL}">x</a>`;
      expect(await check(await dist({ 'index.html': page({ body }) }))).toContain('javascript: URL');
    });

    it('an alt or title that starts like a script URL is text, not a URL', async () => {
      const prose = 'JavaScript: the language I use most';
      const parts = {
        head: `<meta name="description" content="${prose}"/>`,
        body: `<img src="/favicon.svg" alt="${prose}" title="${prose}"/>`,
      };
      expect(await check(await dist({ 'index.html': page(parts) }))).toBe('');
    });

    it.each(['href', 'src', 'action', 'formaction', 'data', 'poster', 'cite', 'background'])(
      'a script URL in %s fails',
      async (name) => {
        const body = `<p ${name}="${SCRIPT_URL}">x</p>`;
        expect(await check(await dist({ 'index.html': page({ body }) }))).toContain('javascript: URL');
      },
    );

    it('prose with commas, semicolons and colons in a description, alt or title passes', async () => {
      const prose = 'Languages: TypeScript, JavaScript: daily; Python: sometimes';
      const parts = {
        head: `<meta name="description" content="${prose}"/>`,
        body: `<img src="/favicon.svg" alt="${prose}" title="${prose}"/>`,
      };
      expect(await check(await dist({ 'index.html': page(parts) }))).toBe('');
    });

    it("a named reference the check can't decode fails", async () => {
      const body = '<a href="/x&unknownname;y">x</a>';
      expect(await check(await dist({ 'index.html': page({ body }) }))).toContain("can't read");
    });

    it('an ordinary query string with & passes', async () => {
      const body = '<a href="/x?a=1&amp;b=2">x</a>';
      expect(await check(await dist({ 'index.html': page({ body }) }))).toBe('');
    });
  });

  describe('scripts and stylesheets', () => {
    const external = 'https://example.com/x';
    it.each([
      [
        'an external script',
        { script: `<script type="module" src="${external}.js" integrity="sha384-x"></script>` },
      ],
      [
        'a missing script',
        { script: '<script type="module" src="/assets/missing.js" integrity="sha384-x"></script>' },
      ],
      [
        'an external stylesheet',
        { stylesheet: `<link rel="stylesheet" href="${external}.css" integrity="sha384-x"/>` },
      ],
      [
        'a missing stylesheet',
        { stylesheet: '<link rel="stylesheet" href="/assets/missing.css" integrity="sha384-x"/>' },
      ],
    ])('%s fails', async (_name, parts: PageParts) => {
      expect(await check(await dist({ 'index.html': page(parts) }))).toContain("isn't a file in dist");
    });

    it('a script loaded twice fails', async () => {
      const twice = `<script type="module" src="/assets/app-b2.js" integrity="${sri(JS)}"></script>`;
      expect(await check(await dist({ 'index.html': page({ head: twice }) }))).toContain('twice');
    });

    it.each(['Stylesheet', 'stylesheet preload'])('rel="%s" still needs integrity', async (rel) => {
      const stylesheet = `<link rel="${rel}" href="/assets/site-a1.css"/>`;
      expect(await check(await dist({ 'index.html': page({ stylesheet }) }))).toContain('integrity');
    });
  });

  describe('page shape', () => {
    it('a different start than the exact doctype, html, head, charset and CSP fails', async () => {
      expect(await check(await dist({ 'index.html': page({ doctype: '<!DOCTYPE html>' }) }))).toContain(
        'exact start',
      );
    });

    it('a second head fails', async () => {
      const body = '<head><title>again</title></head>';
      expect(await check(await dist({ 'index.html': page({ body }) }))).toContain('one <head>');
    });

    it('an xml file is not an allowed type until a sitemap needs it', async () => {
      expect(await check(await dist({ 'sitemap.xml': '<urlset/>' }))).toContain('not an allowed file type');
    });
  });

  describe('budgets', () => {
    it('a script over the gzip budget fails', async () => {
      const js = `var x="${randomBytes(24_000).toString('base64')}";`;
      const files = { 'assets/app-b2.js': js, 'index.html': page({ script: scriptTag(js) }) };
      expect(await check(await dist({ ...files, '404.html': page({ script: scriptTag(js) }) }))).toContain(
        'JS budget',
      );
    });

    it('a page over the HTML budget fails', async () => {
      expect(
        await check(await dist({ 'index.html': page({ body: `<p>${'word '.repeat(7000)}</p>` }) })),
      ).toContain('HTML budget');
    });

    it('a file over the per-file budget fails', async () => {
      const found = await verifyBuild(await dist({ 'big.png': Buffer.alloc(2048, 1) }), {
        machine,
        budgets: { fileBytes: 1024 },
      });
      expect(found.join('\n')).toContain('big.png: over the per-file budget');
    });

    it('a dist over the total budget fails', async () => {
      const found = await verifyBuild(await dist(), { machine, budgets: { distBytes: 100 } });
      expect(found.join('\n')).toContain('total budget');
    });

    it('stylesheets over the gzip budget fail', async () => {
      const found = await verifyBuild(await dist(), { machine, budgets: { cssGzipBytes: 10 } });
      expect(found.join('\n')).toContain('CSS budget');
    });
  });

  describe('head', () => {
    it.each([
      [
        'a refresh redirect',
        '<meta http-equiv="refresh" content="0;url=https://example.com/"/>',
        'http-equiv',
      ],
      ['a base element', '<base href="https://example.com/"/>', '<base>'],
      ['a prefetch link', '<link rel="prefetch" href="https://example.com/x"/>', 'rel="prefetch"'],
      ['an unknown meta name', '<meta name="tracker" content="x"/>', 'meta name="tracker"'],
      ['an unexpected element', '<noscript><p>x</p></noscript>', '<noscript>'],
    ])('%s fails', async (_name, head, problem) => {
      expect(await check(await dist({ 'index.html': page({ head }) }))).toContain(problem);
    });

    it('a refresh redirect in the body fails too', async () => {
      const body = '<meta http-equiv="refresh" content="0;url=https://example.com/"/>';
      expect(await check(await dist({ 'index.html': page({ body }) }))).toContain('http-equiv');
    });
  });

  describe('links on disk', () => {
    it('a symlink or junction in dist fails, since the upload would follow it', async () => {
      const dir = await dist();
      const outside = await mkdtemp(join(tmpdir(), 'outside-'));
      dirs.push(outside);
      await symlink(outside, join(dir, 'linked'), 'junction');
      expect(await check(dir)).toContain('linked: not a regular file or folder');
    });
  });
});

function scriptTag(js: string): string {
  return `<script type="module" src="/assets/app-b2.js" integrity="${sri(js)}"></script>`;
}

function linkTag(css: string): string {
  return `<link rel="stylesheet" href="/assets/site-a1.css" integrity="${sri(css)}"/>`;
}
