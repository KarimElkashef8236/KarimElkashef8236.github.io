import { readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

// Reads a JSON file; every error names the file.
export async function readJsonFile(path: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? 'unknown error';
    throw new Error(`${path}: can't read it (${code})`, { cause: error });
  }
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new Error(`${path}: not valid JSON (${(error as Error).message})`, { cause: error });
  }
}

// Every file under <root>/content, keyed by its path from the repo root with forward slashes.
// JSON is parsed, Markdown is kept as text, anything else is listed as null so the content
// parser can refuse it by name.
export async function readContentTree(root: string): Promise<Map<string, unknown>> {
  const contentDir = join(root, 'content');
  let entries;
  try {
    entries = await readdir(contentDir, { recursive: true, withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Map();
    throw error;
  }
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
  const tree = new Map<string, unknown>();
  for (const file of files) {
    const key = relative(root, file).split(sep).join('/');
    if (file.endsWith('.json')) tree.set(key, await readJsonFile(file));
    else if (file.endsWith('.md')) tree.set(key, await readFile(file, 'utf8'));
    else tree.set(key, null);
  }
  return new Map([...tree].sort(([a], [b]) => (a < b ? -1 : 1)));
}
