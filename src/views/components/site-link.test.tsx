import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { Link } from '../../models/link.ts';
import { SiteLink } from './site-link.tsx';

const render = (link: Link): string => renderToString(<SiteLink link={link} />);

describe('SiteLink', () => {
  it('external links get noopener noreferrer', () => {
    const html = render({ text: 'GitHub', href: 'https://github.com/KarimElkashef8236', target: 'external' });
    expect(html).toBe('<a href="https://github.com/KarimElkashef8236" rel="noopener noreferrer">GitHub</a>');
  });

  it('internal and mailto links get no rel', () => {
    expect(render({ text: 'Home', href: '/', target: 'internal' })).toBe('<a href="/">Home</a>');
    expect(render({ text: 'Mail', href: 'mailto:a@example.com', target: 'mailto' })).toBe(
      '<a href="mailto:a@example.com">Mail</a>',
    );
  });

  it('never opens a new tab', () => {
    expect(render({ text: 'x', href: 'https://example.com', target: 'external' })).not.toContain('target=');
  });

  it('link text is escaped', () => {
    const html = render({ text: '<b>x</b> & co', href: '/', target: 'internal' });
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;b>x&lt;/b> &amp; co');
  });

  it('quotes in href are escaped', () => {
    const html = render({ text: 'x', href: 'https://example.com/"onmouseover="x', target: 'external' });
    expect(html).toContain('&quot;');
    expect(html).not.toContain('"onmouseover');
  });

  it('carries the download file name', () => {
    const html = render({
      text: 'Resume',
      href: '/resume/resume.pdf',
      target: 'internal',
      download: 'Karim_Elkashef_Resume.pdf',
    });
    expect(html).toBe('<a href="/resume/resume.pdf" download="Karim_Elkashef_Resume.pdf">Resume</a>');
  });
});
