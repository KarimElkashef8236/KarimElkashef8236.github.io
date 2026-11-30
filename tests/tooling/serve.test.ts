import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contentType, inside, resolveRequest, startServer } from '../../tooling/serve.ts';

// a fake dist: index, 404, one folder with an index, one asset
const FILES = new Set(['index.html', '404.html', 'dir/index.html', 'assets/app.js', 'empty-dir-marker']);
const DIRS = new Set(['dir', 'assets', 'nested']);
const fakeFs = {
  isFile: (path: string): boolean => FILES.has(path),
  isDir: (path: string): boolean => DIRS.has(path),
};
const resolve = (url: string) => resolveRequest('dist', url, fakeFs);

describe('resolveRequest', () => {
  it('/ serves index.html', () => {
    expect(resolve('/')).toEqual({ status: 200, file: 'index.html' });
  });

  it('/404.html serves with 200', () => {
    expect(resolve('/404.html')).toEqual({ status: 200, file: '404.html' });
  });

  it('unknown paths get 404.html with a 404', () => {
    for (const url of ['/nope', '/projects', '/index.htm', '/nope/', '/assets/missing.js']) {
      expect(resolve(url), url).toEqual({ status: 404, file: '404.html' });
    }
  });

  it('a folder without a trailing slash redirects', () => {
    expect(resolve('/dir')).toEqual({ status: 301, location: '/dir/' });
  });

  it('a folder without an index is a 404, slash or not', () => {
    expect(resolve('/nested')).toEqual({ status: 404, file: '404.html' });
    expect(resolve('/nested/')).toEqual({ status: 404, file: '404.html' });
  });

  it('/dir/ serves dir/index.html', () => {
    expect(resolve('/dir/')).toEqual({ status: 200, file: 'dir/index.html' });
  });

  it('encoded traversal never leaves dist, and never reaches the file system', () => {
    // a file system that blows up on any step out of dist, so the segment check is what keeps
    // these from getting that far, not a lucky miss
    const guarded = {
      isFile: (path: string): boolean => {
        if (path.includes('..')) throw new Error(`asked about ${path}`);
        return fakeFs.isFile(path);
      },
      isDir: (path: string): boolean => {
        if (path.includes('..')) throw new Error(`asked about ${path}`);
        return fakeFs.isDir(path);
      },
    };
    for (const url of [
      '/%2e%2e/x',
      '/..%5cx',
      '/%00',
      '/../index.html',
      '/dir/%2e%2e/%2e%2e/x',
      '/%E0%A4%A',
      '//evil.example/',
      '/..%2fx',
      '/%2e%2e%2fx',
      '/a/..%2f..%2fx',
      '/dir%2f..%2f..%2fx',
      '/..%2F..%2Fx',
    ]) {
      expect(resolveRequest('dist', url, guarded), url).toEqual({ status: 404, file: '404.html' });
    }
  });

  it('query strings and fragments are ignored', () => {
    expect(resolve('/?utm=x')).toEqual({ status: 200, file: 'index.html' });
    expect(resolve('/dir/?a=1#top')).toEqual({ status: 200, file: 'dir/index.html' });
  });

  it('without a 404 page, a miss has no body file', () => {
    const bare = { isFile: (path: string) => path === 'index.html', isDir: () => false };
    expect(resolveRequest('dist', '/nope', bare)).toEqual({ status: 404, file: null });
  });
});

describe('inside', () => {
  const dist = join(tmpdir(), 'site-dist');

  it('maps a dist path to its file', () => {
    expect(inside(dist, 'dir/index.html')).toBe(join(dist, 'dir', 'index.html'));
  });

  it('refuses a path that steps out of dist', () => {
    expect(inside(dist, '../secret.txt')).toBeNull();
  });

  it('refuses a path that steps out through decoded slashes', () => {
    // what dir%2f..%2f..%2fsecret.txt turns into once decoded
    expect(inside(dist, 'dir/../../secret.txt')).toBeNull();
  });

  it("refuses dist's own folder", () => {
    for (const path of ['', '.', 'dir/..']) expect(inside(dist, path), path).toBeNull();
  });
});

describe('contentType', () => {
  it.each([
    ['a.html', 'text/html; charset=utf-8'],
    ['a.css', 'text/css; charset=utf-8'],
    ['a.js', 'text/javascript; charset=utf-8'],
    ['a.svg', 'image/svg+xml'],
    ['a.avif', 'image/avif'],
    ['a.webp', 'image/webp'],
    ['a.mp4', 'video/mp4'],
    ['a.webm', 'video/webm'],
    ['a.vtt', 'text/vtt; charset=utf-8'],
    ['a.woff2', 'font/woff2'],
    ['a.pdf', 'application/pdf'],
    ['a.unknown', 'application/octet-stream'],
  ])('%s is %s', (file, type) => {
    expect(contentType(file)).toBe(type);
  });
});

describe('startServer', () => {
  let server: Server;
  let base = '';
  let root = '';

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'serve-'));
    const dist = join(root, 'dist');
    await mkdir(join(dist, 'dir'), { recursive: true });
    await writeFile(join(dist, 'index.html'), '<p>home</p>');
    await writeFile(join(dist, '404.html'), '<p>not found</p>');
    await writeFile(join(dist, 'dir', 'index.html'), '<p>dir</p>');
    // a file right next to dist that must never be served
    await writeFile(join(root, 'secret.txt'), 'outside dist');
    server = await startServer(dist, 0);
    const address = server.address() as AddressInfo;
    expect(address.address).toBe('127.0.0.1');
    base = `http://127.0.0.1:${String(address.port)}`;
  });

  afterAll(async () => {
    await new Promise<void>((done) => server.close(() => done()));
    await rm(root, { recursive: true, force: true });
  });

  it('serves pages with their content type and no CSP header', async () => {
    const response = await fetch(`${base}/`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('content-security-policy')).toBeNull();
    expect(await response.text()).toBe('<p>home</p>');
  });

  it('answers unknown paths with the 404 page and a 404', async () => {
    const response = await fetch(`${base}/nope`);
    expect(response.status).toBe(404);
    expect(await response.text()).toBe('<p>not found</p>');
  });

  it('redirects a folder to its slash', async () => {
    const response = await fetch(`${base}/dir`, { redirect: 'manual' });
    expect(response.status).toBe(301);
    expect(response.headers.get('location')).toBe('/dir/');
  });

  it('HEAD gets headers and no body', async () => {
    const response = await fetch(`${base}/`, { method: 'HEAD' });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('');
  });

  it('other methods get 405', async () => {
    const response = await fetch(`${base}/`, { method: 'POST', body: 'x' });
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET, HEAD');
  });

  it('never serves a file outside dist, however the path is encoded', async () => {
    for (const path of ['/..%2fsecret.txt', '/%2e%2e%2fsecret.txt', '/dir/..%2f..%2fsecret.txt']) {
      const response = await fetch(`${base}${path}`);
      expect(response.status, path).toBe(404);
      expect(await response.text(), path).not.toContain('outside dist');
    }
  });

  it('only answers requests addressed to this machine', async () => {
    const port = (server.address() as AddressInfo).port;
    const status = (host: string): Promise<number> =>
      new Promise((resolve, reject) => {
        request({ host: '127.0.0.1', port, path: '/', headers: { host } }, (response) => {
          response.resume();
          resolve(response.statusCode ?? 0);
        })
          .on('error', reject)
          .end();
      });
    expect(await status(`127.0.0.1:${String(port)}`)).toBe(200);
    expect(await status(`localhost:${String(port)}`)).toBe(200);
    // what a DNS rebinding page would send
    expect(await status('evil.example')).toBe(421);
  });
});
