import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { ClientAssets } from '../models/assets.ts';
import type { PageMeta } from '../models/page.ts';
import { Document } from './document.tsx';

const CSP = "default-src 'none'; script-src 'self'";
const assets: ClientAssets = {
  css: [{ href: '/assets/site-abc.css', integrity: 'sha384-css' }],
  js: { href: '/assets/app-def.js', integrity: 'sha384-js' },
};
const home: PageMeta = {
  title: 'Karim Elkashef',
  description: 'A description.',
  canonical: 'https://karimelkashef8236.github.io/',
  robots: 'index',
};
const notFound: PageMeta = { title: 'Page not found', description: 'x', canonical: null, robots: 'noindex' };

const render = (meta: PageMeta): string =>
  renderToString(
    <Document lang="en" meta={meta} csp={CSP} assets={assets}>
      <main>hi</main>
    </Document>,
  );

describe('Document', () => {
  const html = render(home);

  it('head starts with charset, then the CSP meta, then referrer, then the rest', () => {
    const head = html.slice(html.indexOf('<head>') + '<head>'.length);
    expect(head.startsWith('<meta charset="utf-8"/><meta http-equiv="Content-Security-Policy"')).toBe(true);
    const order = [
      '<meta charset',
      '<meta http-equiv="Content-Security-Policy"',
      '<meta name="referrer" content="no-referrer"',
      '<meta name="viewport"',
      '<title>',
      '<meta name="description"',
      '<link rel="canonical"',
      '<link rel="icon"',
      '<link rel="stylesheet"',
      '<script type="module"',
    ].map((marker) => html.indexOf(marker));
    expect(order.every((index) => index > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('the CSP meta carries the csp prop verbatim', () => {
    expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="${CSP}"/>`);
  });

  it('one module script with src and integrity, and nothing inline', () => {
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html).toContain('<script type="module" src="/assets/app-def.js" integrity="sha384-js"></script>');
  });

  it('stylesheets carry integrity', () => {
    expect(html).toContain('<link rel="stylesheet" href="/assets/site-abc.css" integrity="sha384-css"/>');
  });

  it('links every stylesheet it is given, in order', () => {
    const two = renderToString(
      <Document
        lang="en"
        meta={home}
        csp={CSP}
        assets={{ ...assets, css: [...assets.css, { href: '/assets/more.css', integrity: 'sha384-more' }] }}
      >
        <main />
      </Document>,
    );
    expect(two.indexOf('site-abc.css')).toBeLessThan(two.indexOf('more.css'));
  });

  it('html has the lang and the title and description come through escaped', () => {
    expect(html).toContain('<html lang="en">');
    const tricky = render({ ...home, title: 'A <b> & "c"', description: 'x "y" <z>' });
    expect(tricky).toContain('<title>A &lt;b> &amp; &quot;c&quot;</title>');
    expect(tricky).toContain('content="x &quot;y&quot; &lt;z>"');
  });

  it('robots noindex only when asked', () => {
    expect(html).not.toContain('name="robots"');
    expect(render(notFound)).toContain('<meta name="robots" content="noindex"/>');
  });

  it('canonical only when set', () => {
    expect(html).toContain('<link rel="canonical" href="https://karimelkashef8236.github.io/"/>');
    expect(render(notFound)).not.toContain('rel="canonical"');
  });

  it('the body holds the children', () => {
    expect(html).toContain('<body><main>hi</main></body>');
  });
});
