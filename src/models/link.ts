import * as v from 'valibot';
import { plainText } from './text.ts';

export type LinkTarget = 'internal' | 'external' | 'mailto';

export interface Link {
  readonly text: string;
  readonly href: string;
  readonly target: LinkTarget;
  // file name the browser saves a download under
  readonly download?: string;
}

// printable ASCII only: no spaces, controls, bidi tricks or look-alike letters
const PRINTABLE = /^[\x21-\x7e]+$/;
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

// https://host[:port] then an optional path, query or fragment. Parsed by hand: the pure layers
// have no URL global, and a strict pattern is easier to reason about than a lenient parser.
const HTTPS = /^https:\/\/([^/?#]*)([/?#].*)?$/;
const LABEL = '[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?';
const HOST = new RegExp(`^(${LABEL}(?:\\.${LABEL})+)(?::(\\d{1,5}))?$`);

interface HttpsParts {
  readonly host: string;
  readonly port: number;
}

function httpsParts(href: string): HttpsParts | null {
  const authority = HTTPS.exec(href)?.[1];
  const match = authority === undefined ? null : HOST.exec(authority);
  if (!match) return null;
  const port = match[2] === undefined ? 443 : Number(match[2]);
  if (port < 1 || port > 65535) return null;
  return { host: (match[1] ?? '').toLowerCase(), port };
}

// null means the href is fine
export function hrefProblem(href: string): string | null {
  if (!PRINTABLE.test(href)) {
    return 'must be printable ASCII with no spaces (encode anything else)';
  }
  if (href.includes('\\')) return 'must not contain a backslash';

  if (href.startsWith('https://')) {
    if ((HTTPS.exec(href)?.[1] ?? '').includes('@')) return 'must not carry a user name or password';
    if (!httpsParts(href)) return 'must be https://host.name with an optional port, path, query or fragment';
    return null;
  }

  if (href.startsWith('mailto:')) {
    const address = href.slice('mailto:'.length);
    if (!EMAIL.test(address)) return 'must be mailto: with exactly one address and nothing after it';
    return null;
  }

  if (href.startsWith('/')) {
    if (href.startsWith('//')) return 'must not start with // (that leaves the site)';
    return null;
  }

  return 'must be an https URL, a mailto: address or a site path starting with /';
}

export function linkTarget(href: string, origin: string): LinkTarget {
  if (href.startsWith('mailto:')) return 'mailto';
  if (href.startsWith('/')) return 'internal';
  const own = httpsParts(origin);
  const other = httpsParts(href);
  return own && other && own.host === other.host && own.port === other.port ? 'internal' : 'external';
}

const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)*\.[A-Za-z0-9]+$/;

export function fileNameProblem(name: string): string | null {
  if (name.length > 100) return 'must be at most 100 characters';
  if (!FILE_NAME.test(name)) {
    return 'must be a plain file name with an extension, like Name_Resume.pdf';
  }
  return null;
}

const problemCheck = (find: (value: string) => string | null) =>
  v.check<string, (issue: v.CheckIssue<string>) => string>(
    (value) => find(value) === null,
    (issue) => find(issue.input) ?? 'is not allowed',
  );

// the shape authors write; the site model adds the target
export const linkInput = v.strictObject({
  text: plainText(120),
  href: v.pipe(v.string('must be text'), problemCheck(hrefProblem)),
  download: v.optional(v.pipe(v.string('must be text'), problemCheck(fileNameProblem))),
});

export type LinkInput = v.InferOutput<typeof linkInput>;

export function toLink(input: LinkInput, origin: string): Link {
  const link = { text: input.text, href: input.href, target: linkTarget(input.href, origin) };
  return input.download === undefined ? link : { ...link, download: input.download };
}
