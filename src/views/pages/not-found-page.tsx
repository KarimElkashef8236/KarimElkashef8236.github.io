import type { VNode } from 'preact';
import type { Site } from '../../models/site.ts';
import { RichText } from '../components/rich-text.tsx';

export function NotFoundPage({ site }: { readonly site: Site }): VNode {
  return (
    <main>
      <h1>{site.notFound.title}</h1>
      <RichText paragraphs={site.notFound.body} />
    </main>
  );
}
