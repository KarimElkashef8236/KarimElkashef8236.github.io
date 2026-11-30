// Shapes of local paths that must never ship or be committed, shared by verify-build and the
// leak check. Every pattern is assembled from parts, so this file holds none of them literally.

export const BACKSLASH = String.fromCharCode(92);
export const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const SLASHES = `[/${escapeRegex(BACKSLASH)}]`;

export const LOCAL_PATH_PATTERNS: readonly RegExp[] = [
  // a drive letter and a slash, unless a letter comes right before it (as in a URL scheme)
  new RegExp(`(?<![A-Za-z0-9+.-])[A-Za-z]:${SLASHES}`),
  // a network share: two backslashes, a host that starts with a letter, a backslash, a share name
  // (regex escapes in source, such as a backslash pair before a dot, don't fit that shape)
  new RegExp(
    `${escapeRegex(BACKSLASH.repeat(2))}[A-Za-z][A-Za-z0-9-]*(?:\\.[A-Za-z0-9-]+)*${escapeRegex(BACKSLASH)}[A-Za-z0-9$_-]`,
  ),
  // home folders
  new RegExp(`${SLASHES}(?:Users|home)${SLASHES}`),
  // a drive as some shells mount it, and as WSL mounts it
  new RegExp(`/[A-Za-z]/${'Users'}/`),
  new RegExp(`/${'mnt'}/[a-z]/`),
  new RegExp(escapeRegex(['%', 'USERPROFILE', '%'].join('')), 'i'),
  new RegExp(['App', 'Data'].join(''), 'i'),
  new RegExp(`${'file'}:${'/'.repeat(2)}`, 'i'),
];

export const decodeHtml = (text: string): string =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(
      /&(quot|apos|lt|gt|amp);/g,
      (_, name: string) => ({ quot: '"', apos: "'", lt: '<', gt: '>', amp: '&' })[name] ?? '',
    );

const decodePercent = (text: string): string =>
  text.replace(/%([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));

const decodeEscapes = (text: string): string =>
  text
    .replace(/\\u([0-9a-f]{4})/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/\\x([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/\\\//g, '/')
    .replace(/\\\\/g, BACKSLASH);

// the text as written, and as it reads once HTML, percent and JS or JSON escapes are undone
export const decodedViews = (text: string): string[] => [
  text,
  decodeHtml(text),
  decodePercent(text),
  decodeEscapes(text),
];

export const hasLocalPath = (text: string): boolean =>
  decodedViews(text).some((view) => LOCAL_PATH_PATTERNS.some((pattern) => pattern.test(view)));
