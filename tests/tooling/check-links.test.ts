import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkExternal, checkLinks } from '../../tooling/check-links.ts';

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const html = (body: string): string =>
  `<!doctype html>\n<html lang="en"><head><title>x</title></head><body>${body}</body></html>\n`;

async function dist(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'links-'));
  dirs.push(dir);
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  return dir;
}

const clean = {
  'index.html': html(
    '<main id="main"><a href="/">home</a> <a href="/about/">about</a> <a href="/about">about, no slash</a> <a href="#main">top</a> <a href="/about/#team">team</a> <a href="https://karimelkashef8236.github.io/about/">same site</a> <a href="https://github.com/KarimElkashef8236">gh</a> <a href="https://github.com/KarimElkashef8236">gh again</a> <a href="mailto:someone@example.com">mail</a> <img src="/img/a.webp" srcset="/img/a.webp 1x, /img/b.webp 2x" alt=""/> <video poster="/img/a.webp"></video></main>',
  ),
  'about/index.html': html('<h2 id="team">Team</h2><a href="../">up</a> <a href="pic.webp">pic</a>'),
  'about/pic.webp': 'x',
  'img/a.webp': 'x',
  'img/b.webp': 'x',
};

describe('checkLinks', () => {
  it('a clean dist passes and lists each external url once', async () => {
    expect(await checkLinks(await dist(clean))).toEqual({
      broken: [],
      external: ['https://github.com/KarimElkashef8236'],
    });
  });

  it('a missing file is broken', async () => {
    const result = await checkLinks(
      await dist({
        ...clean,
        'index.html': html('<a href="/nope/">x</a> <img src="/img/gone.webp" alt=""/>'),
      }),
    );
    expect(result.broken).toEqual([
      { page: 'index.html', url: '/img/gone.webp' },
      { page: 'index.html', url: '/nope/' },
    ]);
  });

  it('a missing anchor is broken, on the same page or another', async () => {
    const result = await checkLinks(
      await dist({ ...clean, 'index.html': html('<a href="#nowhere">x</a> <a href="/about/#nobody">y</a>') }),
    );
    expect(result.broken.map((b) => b.url)).toEqual(['#nowhere', '/about/#nobody']);
  });

  it('a folder with no index page is broken, as it is on Pages', async () => {
    const result = await checkLinks(
      await dist({ ...clean, 'index.html': html('<a href="/img">x</a> <a href="/img/">y</a>') }),
    );
    expect(result.broken.map((b) => b.url)).toEqual(['/img', '/img/']);
  });

  it('only element ids and anchor names count as targets, not meta names', async () => {
    const page =
      '<head><meta name="description" content="x"></head><a name="old"></a><a href="#description">x</a> <a href="#old">y</a>';
    const result = await checkLinks(await dist({ ...clean, 'index.html': html(page) }));
    expect(result.broken.map((b) => b.url)).toEqual(['#description']);
  });

  it('a malformed percent escape is a broken link, not a crash', async () => {
    const result = await checkLinks(
      await dist({ ...clean, 'index.html': html('<a href="/50%-off">x</a> <a href="#100%">y</a>') }),
    );
    expect(result.broken.map((b) => b.url)).toEqual(['#100%', '/50%-off']);
  });

  it('a broken srcset candidate or poster is caught', async () => {
    const result = await checkLinks(
      await dist({
        ...clean,
        'index.html': html(
          '<img src="/img/a.webp" srcset="/img/a.webp 1x, /img/c.webp 2x" alt=""/><video poster="/img/d.webp"></video>',
        ),
      }),
    );
    expect(result.broken.map((b) => b.url)).toEqual(['/img/c.webp', '/img/d.webp']);
  });

  it('external urls are collected, never fetched', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await checkLinks(await dist(clean));
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

describe('checkExternal', () => {
  const response = (status: number): Response => new Response(null, { status });

  it('reports non-2xx answers and network errors', async () => {
    const fetchImpl = vi.fn<typeof fetch>((input) => {
      const url = typeof input === 'string' ? input : '';
      if (url.includes('down')) return Promise.reject(new Error('offline'));
      return Promise.resolve(response(url.includes('gone') ? 404 : 200));
    });
    expect(
      await checkExternal(
        ['https://example.com/ok', 'https://example.com/gone', 'https://down.example.com/'],
        fetchImpl,
      ),
    ).toEqual([
      { url: 'https://example.com/gone', status: 404 },
      { url: 'https://down.example.com/', status: 'error' },
    ]);
  });

  it('retries once before giving up', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('blip'))
      .mockResolvedValueOnce(response(200));
    expect(await checkExternal(['https://example.com/'], fetchImpl)).toEqual([]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('asks with GET, follows redirects and sets a timeout', async () => {
    const fetchImpl = vi.fn<typeof fetch>(() => Promise.resolve(response(200)));
    await checkExternal(['https://example.com/'], fetchImpl);
    const init = fetchImpl.mock.calls[0]?.[1];
    expect(init?.method).toBe('GET');
    expect(init?.redirect).toBe('follow');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });
});
