import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BANNED_CHARACTERS } from '../../src/models/text.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));

// config files at the root plus every source, test and tooling file (fixtures included)
function filesToScan(): string[] {
  const found: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(c|m)?(j|t)sx?$/.test(name)) found.push(path);
    }
  };
  for (const dir of ['src', 'tests', 'tooling']) {
    if (existsSync(join(root, dir))) walk(join(root, dir));
  }
  for (const name of readdirSync(root)) {
    if (/\.(c|m)?(j|t)s$/.test(name)) found.push(join(root, name));
  }
  return found;
}

// every Markdown file a reader of the repo sees: the README, SECURITY.md and everything in docs/
function markdownFiles(): string[] {
  const found = ['README.md', 'SECURITY.md'].map((name) => join(root, name));
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith('.md')) found.push(path);
    }
  };
  walk(join(root, 'docs'));
  return found;
}

describe('docs', () => {
  it('the README, the security policy and the security docs exist', () => {
    for (const path of [
      'README.md',
      'SECURITY.md',
      'docs/content.md',
      'docs/security/threat-model.md',
      'docs/security/pentest-checklist.md',
    ]) {
      expect(existsSync(join(root, path)), path).toBe(true);
    }
  });

  it('every relative link in the docs points at a file that exists', () => {
    const links: string[] = [];
    for (const file of markdownFiles()) {
      for (const match of readFileSync(file, 'utf8').matchAll(/\]\(([^)\s]+)\)/g)) {
        const target = match[1] ?? '';
        if (/^(https:|mailto:|#)/.test(target)) continue;
        links.push(target);
        const path = join(dirname(file), decodeURIComponent(target.split('#')[0] ?? ''));
        expect(existsSync(path), `${relative(root, file)} links to ${target}`).toBe(true);
      }
    }
    expect(links.length).toBeGreaterThan(0);
  });

  it('the README names the pinned pnpm version and where the Node version lives', () => {
    const readme = readFileSync(join(root, 'README.md'), 'utf8');
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { packageManager: string };
    expect(readme).toContain(pkg.packageManager.replace('@', ' '));
    expect(readme).toContain('.node-version');
  });

  it('docs/content.md names every kind of character plain text refuses', () => {
    // Markdown wraps lines anywhere, so a name may break across two
    const doc = readFileSync(join(root, 'docs', 'content.md'), 'utf8')
      .toLowerCase()
      .replace(/\s+/g, ' ');
    for (const banned of BANNED_CHARACTERS) expect(doc, banned.name).toContain(banned.name.toLowerCase());
  });

  it('docs/content.md names every key site.json holds', () => {
    const doc = readFileSync(join(root, 'docs', 'content.md'), 'utf8');
    const site = JSON.parse(readFileSync(join(root, 'content', 'site.json'), 'utf8')) as {
      notFound: object;
    };
    for (const key of [...Object.keys(site), ...Object.keys(site.notFound)]) {
      expect(doc, key).toContain(`\`${key}\``);
    }
  });
});

describe('architecture decision records', () => {
  const adrs = readdirSync(join(root, 'docs', 'adr'));

  it('are numbered from 0001 with no gaps, through at least 0010', () => {
    const numbers = adrs.map((name) => Number(name.slice(0, 4))).sort((a, b) => a - b);
    expect(numbers).toEqual(numbers.map((_, index) => index + 1));
    expect(numbers.length).toBeGreaterThanOrEqual(10);
  });

  it('are numbered files with a title and a status', () => {
    expect(adrs.length).toBeGreaterThan(0);
    for (const name of adrs) {
      expect(name).toMatch(/^\d{4}-[a-z0-9-]+\.md$/);
      const text = readFileSync(join(root, 'docs', 'adr', name), 'utf8');
      expect(text, name).toMatch(new RegExp(`^# ADR-${name.slice(0, 4)}: \\S`));
      expect(text, name).toMatch(/^Status: (proposed|accepted|superseded)/m);
    }
  });

  it('every ADR a file cites exists', () => {
    const cited = new Map<string, string>();
    for (const file of filesToScan()) {
      for (const match of readFileSync(file, 'utf8').matchAll(/docs\/adr\/(\d{4})/g)) {
        cited.set(match[1] ?? '', relative(root, file));
      }
    }
    expect(cited.size).toBeGreaterThan(0);
    for (const [number, file] of cited) {
      expect(
        adrs.some((name) => name.startsWith(`${number}-`)),
        `${file} cites docs/adr/${number}`,
      ).toBe(true);
    }
  });
});
