import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseContent } from '../../src/models/content.ts';
import { readContentTree } from '../../src/platform/content-files.ts';

// The real content tree goes through the same reader and parsers as the build, so a content
// edit that breaks a schema fails the unit run too.

const root = fileURLToPath(new URL('../../', import.meta.url));

describe('content files', () => {
  it('every content file parses', async () => {
    const files = await readContentTree(root);
    expect(files.size).toBeGreaterThan(0);
    expect(() => parseContent(files, '2026-11-30')).not.toThrow();
  });
});
