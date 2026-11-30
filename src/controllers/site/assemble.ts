import type { ClientAssets } from '../../models/assets.ts';
import type { Content } from '../../models/content.ts';
import type { OutputFile } from '../../models/output.ts';
import { SITE_CSP } from './csp.ts';
import { renderPage } from './render-page.tsx';
import { routes } from './routes.tsx';

// Every page of the site as text, ready to write. Pure: no file system here.
export function assembleSite(content: Content, assets: ClientAssets): readonly OutputFile[] {
  const ctx = { site: content.site, assets, csp: SITE_CSP };
  return routes(content.site).map((route) => ({
    path: route.outFile,
    contents: renderPage(route.meta, route.body, ctx),
  }));
}
