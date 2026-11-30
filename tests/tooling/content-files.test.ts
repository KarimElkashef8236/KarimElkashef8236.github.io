import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseContent } from '../../src/models/content.ts';

// The real content tree goes through the same parsers as the build, so a content edit that
// breaks a schema fails the unit run too.

const root = fileURLToPath(new URL('../../', import.meta.url));

function contentFiles(): Map<string, unknown> {
  const files = new Map<string, unknown>();
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        walk(path);
        continue;
      }
      const key = relative(root, path).split(sep).join('/');
      const text = readFileSync(path, 'utf8');
      files.set(key, name.endsWith('.json') ? (JSON.parse(text) as unknown) : text);
    }
  };
  walk(join(root, 'content'));
  return files;
}

describe('content files', () => {
  it('every content file parses', () => {
    const files = contentFiles();
    expect(files.size).toBeGreaterThan(0);
    expect(() => parseContent(files, '2026-11-30')).not.toThrow();
  });
});
