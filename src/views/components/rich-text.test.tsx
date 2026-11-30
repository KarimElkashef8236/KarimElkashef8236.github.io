import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { Paragraph } from '../../models/site.ts';
import { RichText } from './rich-text.tsx';

const render = (paragraphs: readonly Paragraph[]): string =>
  renderToString(<RichText paragraphs={paragraphs} />);

describe('RichText', () => {
  it('one paragraph element per paragraph', () => {
    expect(render([['one'], ['two']])).toBe('<p>one</p><p>two</p>');
  });

  it('text and links keep their order', () => {
    const html = render([['See ', { text: 'GitHub', href: '/gh', target: 'internal' }, ' now.']]);
    expect(html).toBe('<p>See <a href="/gh">GitHub</a> now.</p>');
  });

  it('escapes markup in text', () => {
    expect(render([['<script>alert(1)</script>']])).toBe('<p>&lt;script>alert(1)&lt;/script></p>');
  });
});
