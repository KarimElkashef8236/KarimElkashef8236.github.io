// Shapes of local paths that must never ship or be committed, shared by verify-build and the
// leak check. Every pattern is assembled from parts, so this file holds none of them literally.

export const BACKSLASH = String.fromCharCode(92);
export const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const SLASHES = `[/${escapeRegex(BACKSLASH)}]`;

// a drive letter, a slash and a folder name, standing where a path starts. In repo text and
// commit messages that's the start, or after a space, a quote, a bracket, an equals sign, a
// slash, a comma, a colon or a semicolon. Minified script often has a comma, a one-letter key, a
// colon and a regex in a row, so there a slash, comma, colon or semicolon doesn't count.
const drivePath = (startsAfter: string): RegExp =>
  new RegExp(`(?<![^${startsAfter}])[A-Za-z]:${SLASHES}(?=[A-Za-z0-9_$.%~ -])`);
const NARROW_START = `\\s"'\`(=>\\[`;
const WIDE_START = `${NARROW_START}/,:;`;

const OTHER_PATTERNS: readonly RegExp[] = [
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
const TEXT_PATTERNS = [drivePath(WIDE_START), ...OTHER_PATTERNS];
const SCRIPT_PATTERNS = [drivePath(NARROW_START), ...OTHER_PATTERNS];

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

// A web address loses its scheme and host (a host is no path), but its path and query are still
// checked. A dev server address stays whole: its /@fs/ paths are this machine's folders.
const DEV_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;
const withoutWebHosts = (text: string): string =>
  text.replace(/\bhttps?:\/\/([^\s"'<>()`/?#]*)/gi, (whole, host: string) =>
    DEV_HOST.test(host) ? whole : '',
  );

export const hasLocalPath = (text: string, options: { readonly minifiedScript?: boolean } = {}): boolean => {
  const patterns = options.minifiedScript === true ? SCRIPT_PATTERNS : TEXT_PATTERNS;
  return decodedViews(text).some((view) => {
    const plain = withoutWebHosts(view);
    return patterns.some((pattern) => pattern.test(plain));
  });
};
