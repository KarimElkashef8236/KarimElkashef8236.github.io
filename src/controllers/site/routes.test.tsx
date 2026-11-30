import { describe, expect, it } from 'vitest';
import type { Site } from '../../models/site.ts';
import { routes } from './routes.tsx';

const site: Site = {
  name: 'Karim Elkashef',
  origin: 'https://karimelkashef8236.github.io',
  lang: 'en',
  description: 'A description.',
  intro: [['Hello.']],
  notFound: { title: 'Page not found', body: [['Nothing here.']] },
};

describe('routes', () => {
  const all = routes(site);
  const byFile = (file: string) => all.find((route) => route.outFile === file);

  it('home and 404 exist with unique out files', () => {
    expect(all.map((route) => route.outFile)).toEqual(['index.html', '404.html']);
  });

  it('home is canonical at the origin', () => {
    expect(byFile('index.html')?.meta).toEqual({
      title: 'Karim Elkashef',
      description: 'A description.',
      canonical: 'https://karimelkashef8236.github.io/',
      robots: 'index',
    });
  });

  it('404 is noindex with no canonical', () => {
    expect(byFile('404.html')?.meta).toMatchObject({ canonical: null, robots: 'noindex' });
  });

  it('titles come from content', () => {
    expect(byFile('404.html')?.meta.title).toBe('Page not found | Karim Elkashef');
  });
});
