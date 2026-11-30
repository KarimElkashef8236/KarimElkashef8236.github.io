import type { VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import type { ClientAssets } from '../../models/assets.ts';
import type { PageMeta } from '../../models/page.ts';
import type { Site } from '../../models/site.ts';
import { Document } from '../../views/document.tsx';

export interface RenderContext {
  readonly site: Site;
  readonly assets: ClientAssets;
  readonly csp: string;
}

export function renderPage(meta: PageMeta, body: VNode, ctx: RenderContext): string {
  const html = renderToString(
    <Document lang={ctx.site.lang} meta={meta} csp={ctx.csp} assets={ctx.assets}>
      {body}
    </Document>,
  );
  return `<!doctype html>\n${html}\n`;
}
