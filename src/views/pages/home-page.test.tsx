import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { Site } from '../../models/site.ts';
import { HomePage } from './home-page.tsx';
import { NotFoundPage } from './not-found-page.tsx';

const site: Site = {
  name: 'Karim Elkashef',
  origin: 'https://karimelkashef8236.github.io',
  lang: 'en',
  description: 'A description.',
  intro: [
    ['First paragraph.'],
    ['Code on ', { text: 'GitHub', href: 'https://github.com/KarimElkashef8236', target: 'external' }, '.'],
  ],
  notFound: {
    title: 'Page not found',
    body: [["There's nothing here. ", { text: 'Home', href: '/', target: 'internal' }, '.']],
  },
};

const NO_INLINE = / (style|on[a-z]+)=/;

describe('HomePage', () => {
  const html = renderToString(<HomePage site={site} />);

  it('the name is the only h1', () => {
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain('<h1>Karim Elkashef</h1>');
  });

  it('content sits in main', () => {
    expect(html.startsWith('<main')).toBe(true);
    expect(html.endsWith('</main>')).toBe(true);
    expect(html).toContain('<p>First paragraph.</p>');
  });

  it('no style or event attributes', () => {
    expect(html).not.toMatch(NO_INLINE);
  });
});

describe('NotFoundPage', () => {
  const html = renderToString(<NotFoundPage site={site} />);

  it('shows the 404 title and body from content', () => {
    expect(html).toContain('<h1>Page not found</h1>');
    expect(html).toContain('<a href="/">Home</a>');
    expect(html.startsWith('<main')).toBe(true);
  });

  it('no style or event attributes', () => {
    expect(html).not.toMatch(NO_INLINE);
  });
});
