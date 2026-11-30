import type { ComponentChildren, VNode } from 'preact';
import type { ClientAssets } from '../models/assets.ts';
import type { PageMeta } from '../models/page.ts';

export interface DocumentProps {
  readonly lang: string;
  readonly meta: PageMeta;
  readonly csp: string;
  readonly assets: ClientAssets;
  readonly children: ComponentChildren;
}

// The HTML shell. Order in <head> matters: charset first, then the CSP, which only covers what
// comes after it, then the referrer policy. Everything else is external and carries SRI.
export function Document({ lang, meta, csp, assets, children }: DocumentProps): VNode {
  return (
    <html lang={lang}>
      <head>
        <meta charset="utf-8" />
        <meta http-equiv="Content-Security-Policy" content={csp} />
        <meta name="referrer" content="no-referrer" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{meta.title}</title>
        <meta name="description" content={meta.description} />
        {meta.canonical === null ? null : <link rel="canonical" href={meta.canonical} />}
        {meta.robots === 'noindex' ? <meta name="robots" content="noindex" /> : null}
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        {assets.css.map((sheet) => (
          <link rel="stylesheet" href={sheet.href} integrity={sheet.integrity} />
        ))}
        <script type="module" src={assets.js.href} integrity={assets.js.integrity}></script>
      </head>
      <body>{children}</body>
    </html>
  );
}
