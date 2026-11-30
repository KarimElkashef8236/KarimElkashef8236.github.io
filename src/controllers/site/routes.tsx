import type { VNode } from 'preact';
import type { PageMeta } from '../../models/page.ts';
import type { Site } from '../../models/site.ts';
import { HomePage } from '../../views/pages/home-page.tsx';
import { NotFoundPage } from '../../views/pages/not-found-page.tsx';

export interface Route {
  // path under dist; later pages use <path>/index.html so URLs end in /
  readonly outFile: string;
  readonly meta: PageMeta;
  readonly body: VNode;
}

export function routes(site: Site): readonly Route[] {
  return [
    {
      outFile: 'index.html',
      meta: {
        title: site.name,
        description: site.description,
        canonical: `${site.origin}/`,
        robots: 'index',
      },
      body: <HomePage site={site} />,
    },
    {
      // GitHub Pages serves 404.html, with a 404 status, for any path it doesn't know
      outFile: '404.html',
      meta: {
        title: `${site.notFound.title} | ${site.name}`,
        description: site.description,
        canonical: null,
        robots: 'noindex',
      },
      body: <NotFoundPage site={site} />,
    },
  ];
}
