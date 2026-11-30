// The build: read and validate every content file, render every page, then write dist in one
// swap. Nothing is written until everything has been validated and rendered.
import { join } from 'node:path';
import process from 'node:process';
import { ContentError } from './models/content-error.ts';
import { parseContent } from './models/content.ts';
import { assembleSite } from './controllers/site/assemble.ts';
import { loadClientAssets } from './platform/client-assets.ts';
import { readContentTree } from './platform/content-files.ts';
import { listPublicFiles, writeSite } from './platform/output.ts';

export interface BuildOptions {
  readonly root: string;
  // YYYY-MM-DD; content checks such as "not in the future" compare against it
  readonly buildDate: string;
}

export async function build({ root, buildDate }: BuildOptions): Promise<void> {
  const content = parseContent(await readContentTree(root), buildDate);
  const { assets, copies } = await loadClientAssets(join(root, '.build', 'client'));
  const pages = assembleSite(content, assets);
  const publicFiles = await listPublicFiles(join(root, 'public'));
  await writeSite(join(root, 'dist'), pages, [...copies, ...publicFiles]);
}

// today in UTC, unless SOURCE_DATE pins it (tests, reproducible builds)
const buildDateFromEnv = (): string => process.env['SOURCE_DATE'] ?? new Date().toISOString().slice(0, 10);

if (import.meta.main) {
  try {
    await build({ root: process.cwd(), buildDate: buildDateFromEnv() });
    process.stdout.write('Built dist/\n');
  } catch (error) {
    if (!(error instanceof ContentError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
}
