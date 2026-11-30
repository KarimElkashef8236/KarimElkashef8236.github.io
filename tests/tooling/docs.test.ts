import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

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

describe('architecture decision records', () => {
  const adrs = readdirSync(join(root, 'docs', 'adr'));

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
