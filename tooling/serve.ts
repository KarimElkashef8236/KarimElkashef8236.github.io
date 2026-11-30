// A local static server that answers the way GitHub Pages does: index.html for folders, a 301 to
// add the trailing slash, 404.html with a 404 for anything else, and no extra headers (so no CSP
// header either; the page's meta tag has to do the work, as it does live). Binds 127.0.0.1 only.
// Usage: node tooling/serve.ts dist [--port 4173]
import { statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { isAbsolute, relative, resolve } from 'node:path';

export type Resolution =
  | { readonly status: 200; readonly file: string }
  | { readonly status: 301; readonly location: string }
  | { readonly status: 404; readonly file: string | null };

export interface FileChecks {
  isFile(path: string): boolean;
  isDir(path: string): boolean;
}

const TYPES: Readonly<Record<string, string>> = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  json: 'application/json',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  ico: 'image/x-icon',
  mp4: 'video/mp4',
  webm: 'video/webm',
  vtt: 'text/vtt; charset=utf-8',
  woff2: 'font/woff2',
  txt: 'text/plain; charset=utf-8',
  xml: 'application/xml',
  webmanifest: 'application/manifest+json',
  pdf: 'application/pdf',
};

export function contentType(file: string): string {
  const ext = file.slice(file.lastIndexOf('.') + 1).toLowerCase();
  return Object.hasOwn(TYPES, ext) ? (TYPES[ext] ?? '') : 'application/octet-stream';
}

// urlPath is the request path as sent; file paths in the result are relative to dist
export function resolveRequest(_distDir: string, urlPath: string, fs: FileChecks): Resolution {
  const notFound: Resolution = { status: 404, file: fs.isFile('404.html') ? '404.html' : null };
  const raw = urlPath.split(/[?#]/)[0] ?? '';
  if (!raw.startsWith('/') || raw.startsWith('//')) return notFound;

  const segments: string[] = [];
  for (const part of raw.slice(1).split('/')) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(part);
    } catch {
      return notFound;
    }
    // anything that could walk out of dist or confuse the file system is simply not found,
    // including a slash that only appears once decoded (..%2f)
    if (decoded === '.' || decoded === '..' || /[/\\\0:]/.test(decoded)) return notFound;
    segments.push(decoded);
  }

  const trailingSlash = segments.at(-1) === '';
  const path = segments.filter((segment) => segment !== '').join('/');
  if (trailingSlash) {
    const index = path === '' ? 'index.html' : `${path}/index.html`;
    return fs.isFile(index) ? { status: 200, file: index } : notFound;
  }
  if (fs.isFile(path)) return { status: 200, file: path };
  if (fs.isDir(path) && fs.isFile(`${path}/index.html`)) return { status: 301, location: `${raw}/` };
  return notFound;
}

// the file on disk for a dist path, or null if it would land anywhere outside dist
export function inside(distDir: string, path: string): string | null {
  const root = resolve(distDir);
  const full = resolve(root, ...path.split('/'));
  const back = relative(root, full);
  return back === '' || back.startsWith('..') || isAbsolute(back) ? null : full;
}

const diskChecks = (distDir: string): FileChecks => {
  const stat = (path: string) => {
    const full = inside(distDir, path);
    return full === null ? undefined : statSync(full, { throwIfNoEntry: false });
  };
  return {
    isFile: (path) => stat(path)?.isFile() === true,
    isDir: (path) => stat(path)?.isDirectory() === true,
  };
};

// Answers only requests addressed to this machine, so a page that rebinds its own host name to
// 127.0.0.1 can't read the site through it.
const localHost = (host: string | undefined, port: number): boolean =>
  host === `127.0.0.1:${String(port)}` || host === `localhost:${String(port)}`;

export function startServer(distDir: string, port: number): Promise<Server> {
  const checks = diskChecks(distDir);
  const server = createServer((request, response) => {
    void (async () => {
      const address = server.address();
      const boundPort = typeof address === 'object' && address ? address.port : port;
      if (!localHost(request.headers.host, boundPort)) {
        response.writeHead(421).end();
        return;
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405, { allow: 'GET, HEAD' }).end();
        return;
      }
      const result = resolveRequest(distDir, request.url ?? '/', checks);
      if (result.status === 301) {
        response.writeHead(301, { location: result.location }).end();
        return;
      }
      const full = result.file === null ? null : inside(distDir, result.file);
      const body = full === null ? Buffer.from('Not found') : await readFile(full);
      response.writeHead(result.status, {
        'content-type': result.file === null ? 'text/plain; charset=utf-8' : contentType(result.file),
        'content-length': body.length,
      });
      response.end(request.method === 'HEAD' ? undefined : body);
    })().catch(() => {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      resolve(server);
    });
  });
}

if (import.meta.main) {
  const dir = process.argv[2] ?? 'dist';
  const portFlag = process.argv.indexOf('--port');
  const port = portFlag > 0 ? Number(process.argv[portFlag + 1]) : 4173;
  await startServer(dir, port);
  console.log(`Serving ${dir} at http://127.0.0.1:${String(port)}/`);
}
