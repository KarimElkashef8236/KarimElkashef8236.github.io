import type { VNode } from 'preact';
import type { Paragraph } from '../../models/site.ts';
import { SiteLink } from './site-link.tsx';

// Structured inline text: each paragraph is a list of plain strings and links, in order.
export function RichText({ paragraphs }: { readonly paragraphs: readonly Paragraph[] }): VNode {
  return (
    <>
      {paragraphs.map((paragraph) => (
        <p>{paragraph.map((piece) => (typeof piece === 'string' ? piece : <SiteLink link={piece} />))}</p>
      ))}
    </>
  );
}
