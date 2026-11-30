import { describe, expect, it } from 'vitest';
import { SCRIPT_URL } from '../../tests/support/tripwires.ts';
import { ContentError } from './content-error.ts';
import { parseSite } from './site.ts';

const SOURCE = 'content/site.json';

// raw JSON as an author would write it, so tests can break it any way they like
const skeleton = () => ({
  name: 'Karim Elkashef',
  origin: 'https://karimelkashef8236.github.io',
  lang: 'en',
  description: "Karim Elkashef's portfolio. Projects, demos and resume coming soon.",
  intro: [
    ["I'm putting this site together right now. Projects, demos and my resume land here soon."],
    ['Meanwhile, my code lives on ', { text: 'GitHub', href: 'https://github.com/KarimElkashef8236' }, '.'],
  ] as unknown[][],
  notFound: {
    title: 'Page not found',
    body: [["There's nothing at this address. ", { text: 'Back to the home page', href: '/' }, '.']],
  },
});

const problems = (raw: unknown): string => {
  try {
    parseSite(raw, SOURCE);
  } catch (error) {
    if (error instanceof ContentError) return error.message;
    throw error;
  }
  throw new Error('expected a ContentError');
};

describe('site content', () => {
  it('parses the skeleton content', () => {
    const site = parseSite(skeleton(), SOURCE);
    expect(site.name).toBe('Karim Elkashef');
    expect(site.intro).toHaveLength(2);
    expect(site.intro[1]?.[1]).toEqual({
      text: 'GitHub',
      href: 'https://github.com/KarimElkashef8236',
      target: 'external',
    });
    expect(site.notFound.body[0]?.[1]).toMatchObject({ href: '/', target: 'internal' });
  });

  it('keeps the spaces next to links', () => {
    const site = parseSite(skeleton(), SOURCE);
    expect(site.intro[1]?.[0]).toBe('Meanwhile, my code lives on ');
    expect(site.notFound.body[0]?.[0]).toBe("There's nothing at this address. ");
  });

  it('a piece between two links keeps its spaces but holds more than spaces', () => {
    const link = { text: 'A', href: '/a' };
    const raw = skeleton();
    raw.intro[0] = [link, ' and ', link];
    expect(parseSite(raw, SOURCE).intro[0]?.[1]).toBe(' and ');
    for (const blank of ['', ' ', '   ']) {
      raw.intro[0] = [link, blank, link];
      expect(problems(raw), JSON.stringify(blank)).toContain('intro.0.1');
    }
  });

  it('two links in a row need a text piece between them', () => {
    const link = { text: 'A', href: '/a' };
    const raw = skeleton();
    raw.intro[0] = [link, link];
    expect(problems(raw)).toContain('intro.0: two links in a row need a text piece between them');
    raw.intro[0] = ['See ', link, ', ', link, '.'];
    expect(parseSite(raw, SOURCE).intro[0]).toHaveLength(5);
  });

  it('still trims single-value fields', () => {
    expect(parseSite({ ...skeleton(), name: '  Karim Elkashef  ' }, SOURCE).name).toBe('Karim Elkashef');
  });

  it('rejects an unknown key with its path', () => {
    const { name, ...rest } = skeleton();
    expect(problems({ ...rest, nmae: name })).toMatch(/content\/site\.json: nmae: /);
  });

  it('names the dotted path of a bad href', () => {
    const raw = skeleton();
    raw.intro[1] = ['Meanwhile, my code lives on ', { text: 'GitHub', href: SCRIPT_URL }, '.'];
    expect(problems(raw)).toContain('content/site.json: intro.1.1.href: ');
  });

  it('rejects another origin', () => {
    expect(problems({ ...skeleton(), origin: 'https://evil.example' })).toContain(
      'content/site.json: origin: ',
    );
  });

  it('rejects a missing name', () => {
    const { name: _name, ...rest } = skeleton();
    expect(problems(rest)).toContain('content/site.json: name: ');
  });

  it('rejects a typo inside a link', () => {
    const raw = skeleton();
    raw.intro[1] = ['See ', { text: 'GitHub', hrfe: 'https://github.com/KarimElkashef8236' }, '.'];
    expect(problems(raw)).toContain('content/site.json: intro.1.1');
  });

  it('reports every problem, one per line', () => {
    const message = problems({ ...skeleton(), origin: 'https://evil.example', lang: 'fr' });
    expect(message.split('\n')).toHaveLength(2);
  });

  it('carries a download file name through', () => {
    const raw = skeleton();
    raw.intro[0] = [{ text: 'Resume', href: '/resume/resume.pdf', download: 'Karim_Elkashef_Resume.pdf' }];
    expect(parseSite(raw, SOURCE).intro[0]?.[0]).toMatchObject({ download: 'Karim_Elkashef_Resume.pdf' });
  });

  it('rejects an empty paragraph and empty intro', () => {
    expect(problems({ ...skeleton(), intro: [] })).toContain('intro');
    expect(problems({ ...skeleton(), intro: [[]] })).toContain('intro.0');
  });

  it('is not fooled by a non-object', () => {
    expect(problems('just a string')).toContain('content/site.json: ');
    expect(problems(null)).toContain('content/site.json: ');
  });
});
