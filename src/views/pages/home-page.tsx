import type { VNode } from 'preact';
import type { Site } from '../../models/site.ts';
import { RichText } from '../components/rich-text.tsx';

export function HomePage({ site }: { readonly site: Site }): VNode {
  return (
    <main>
      <h1>{site.name}</h1>
      <RichText paragraphs={site.intro} />
    </main>
  );
}
