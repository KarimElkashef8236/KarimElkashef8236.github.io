import type { VNode } from 'preact';
import type { Link } from '../../models/link.ts';

// Links open in place. Anything leaving the site gets noopener noreferrer.
export function SiteLink({ link }: { readonly link: Link }): VNode {
  return (
    <a
      href={link.href}
      rel={link.target === 'external' ? 'noopener noreferrer' : undefined}
      download={link.download}
    >
      {link.text}
    </a>
  );
}
