import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readContentTree, readJsonFile } from './content-files.ts';

const dirs: string[] = [];
const tempDir = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), 'content-'));
  dirs.push(dir);
  return dir;
};
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('readJsonFile', () => {
  it('reads valid JSON', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'a.json'), '{"a": [1, "two"]}');
    expect(await readJsonFile(join(dir, 'a.json'))).toEqual({ a: [1, 'two'] });
  });

  it('bad JSON names the file', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'broken.json'), '{"a": ');
    await expect(readJsonFile(join(dir, 'broken.json'))).rejects.toThrow(/broken\.json: not valid JSON/);
  });

  it('a missing file names the file', async () => {
    const dir = await tempDir();
    await expect(readJsonFile(join(dir, 'gone.json'))).rejects.toThrow(/gone\.json/);
  });
});

describe('readContentTree', () => {
  it('maps every file under content/ by its repo path, JSON parsed and Markdown as text', async () => {
    const root = await tempDir();
    await mkdir(join(root, 'content', 'projects', 'demo'), { recursive: true });
    await writeFile(join(root, 'content', 'site.json'), '{"name": "x"}');
    await writeFile(join(root, 'content', 'projects', 'demo', 'story.md'), '# Hi\n');
    await writeFile(join(root, 'content', 'projects', 'demo', 'notes.txt'), 'x');
    const tree = await readContentTree(root);
    expect([...tree.keys()]).toEqual([
      'content/projects/demo/notes.txt',
      'content/projects/demo/story.md',
      'content/site.json',
    ]);
    expect(tree.get('content/site.json')).toEqual({ name: 'x' });
    expect(tree.get('content/projects/demo/story.md')).toBe('# Hi\n');
    // other files are listed so the content parser can refuse them by name
    expect(tree.get('content/projects/demo/notes.txt')).toBeNull();
  });

  it('a missing content folder is an empty tree', async () => {
    expect((await readContentTree(await tempDir())).size).toBe(0);
  });
});
