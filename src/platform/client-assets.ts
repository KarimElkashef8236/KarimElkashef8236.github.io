import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AssetRef, ClientAssets } from '../models/assets.ts';
import { readJsonFile } from './content-files.ts';
import type { CopyFile } from './output.ts';

// the two inputs the client build bundles, as they appear in Vite's manifest
export const CLIENT_ENTRIES = {
  js: 'src/controllers/client/main.ts',
  css: 'src/views/styles/main.css',
} as const;

export function sriSha384(bytes: Uint8Array): string {
  return `sha384-${createHash('sha384').update(bytes).digest('base64')}`;
}

const ASSET_FILE = /^assets\/[A-Za-z0-9_-]+\.(js|css)$/;

function entryFile(manifest: unknown, key: string, extension: '.js' | '.css'): string {
  const entry =
    typeof manifest === 'object' && manifest !== null && Object.hasOwn(manifest, key)
      ? (manifest as Record<string, unknown>)[key]
      : undefined;
  const file = typeof entry === 'object' && entry !== null && 'file' in entry ? entry.file : undefined;
  if (typeof file !== 'string')
    throw new Error(`client manifest has no entry for ${key}; run pnpm build:client`);
  if (!ASSET_FILE.test(file) || !file.endsWith(extension)) {
    throw new Error(
      `client manifest entry ${key} points at ${JSON.stringify(file)}, not an ${extension} under assets/`,
    );
  }
  return file;
}

// Reads the client build's manifest and returns what the pages link to (with SRI) and which
// files to copy into dist. Only the files the manifest names for the two entries are copied.
export async function loadClientAssets(
  clientDir: string,
): Promise<{ readonly assets: ClientAssets; readonly copies: readonly CopyFile[] }> {
  const manifest = await readJsonFile(join(clientDir, '.vite', 'manifest.json'));
  const jsFile = entryFile(manifest, CLIENT_ENTRIES.js, '.js');
  const cssFile = entryFile(manifest, CLIENT_ENTRIES.css, '.css');
  const ref = async (file: string): Promise<AssetRef> => ({
    href: `/${file}`,
    integrity: sriSha384(await readFile(join(clientDir, ...file.split('/')))),
  });
  return {
    assets: { js: await ref(jsFile), css: [await ref(cssFile)] },
    copies: [jsFile, cssFile].map((file) => ({ from: join(clientDir, ...file.split('/')), to: file })),
  };
}
