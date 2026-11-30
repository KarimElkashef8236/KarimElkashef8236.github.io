import { describe, expect, it } from 'vitest';
import { ContentError } from './content-error.ts';
import { parseContent } from './content.ts';

const site = {
  name: 'Karim Elkashef',
  origin: 'https://karimelkashef8236.github.io',
  lang: 'en',
  description: 'A test description.',
  intro: [['Hello.']],
  notFound: { title: 'Page not found', body: [['Nothing here.']] },
};

const errorOf = (run: () => unknown): ContentError => {
  try {
    run();
  } catch (error) {
    if (error instanceof ContentError) return error;
    throw error;
  }
  throw new Error('expected a ContentError');
};

describe('parseContent', () => {
  it('parses every content file through its parser', () => {
    const content = parseContent(new Map([['content/site.json', site]]), '2026-11-30');
    expect(content.site.name).toBe('Karim Elkashef');
  });

  it('refuses a file no parser knows', () => {
    const files = new Map<string, unknown>([
      ['content/site.json', site],
      ['content/stray.json', {}],
    ]);
    expect(errorOf(() => parseContent(files, '2026-11-30')).issues).toEqual([
      'content/stray.json: no parser handles this file',
    ]);
  });

  it('requires site.json', () => {
    expect(errorOf(() => parseContent(new Map(), '2026-11-30')).message).toContain(
      'content/site.json: missing',
    );
  });

  it('collects problems from every file before failing', () => {
    const files = new Map<string, unknown>([
      ['content/site.json', { ...site, lang: 'fr' }],
      ['content/stray.json', {}],
    ]);
    expect(errorOf(() => parseContent(files, '2026-11-30')).issues).toHaveLength(2);
  });

  it('needs a real build date', () => {
    expect(
      errorOf(() => parseContent(new Map([['content/site.json', site]]), '2026-02-30')).message,
    ).toContain('build date');
  });
});
