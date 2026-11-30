import * as v from 'valibot';
import { ContentError } from './content-error.ts';
import { linkInput, toLink, type Link, type LinkInput } from './link.ts';
import { inlineText, plainText } from './text.ts';

export const SITE_ORIGIN = 'https://karimelkashef8236.github.io';

export type Inline = string | Link;
export type Paragraph = readonly Inline[];

export interface Site {
  readonly name: string;
  readonly origin: string;
  readonly lang: 'en';
  readonly description: string;
  readonly intro: readonly Paragraph[];
  readonly notFound: { readonly title: string; readonly body: readonly Paragraph[] };
}

const paragraph = v.pipe(
  v.array(v.union([inlineText(), linkInput], 'must be text or a link { text, href }'), 'must be a list'),
  v.minLength(1, 'a paragraph needs at least one piece'),
  v.maxLength(20, 'a paragraph has at most 20 pieces'),
  // links back to back would render as one run of link text; a text piece has to sit between
  v.check(
    (items) =>
      !items.some((item, i) => i > 0 && typeof item !== 'string' && typeof items[i - 1] !== 'string'),
    'two links in a row need a text piece between them',
  ),
);

const paragraphs = (max: number) =>
  v.pipe(
    v.array(paragraph, 'must be a list of paragraphs'),
    v.minLength(1, 'needs at least one paragraph'),
    v.maxLength(max, `has at most ${String(max)} paragraphs`),
  );

// valibot reports an unknown key and a non-object through the same message
const objectMessage =
  (what: string) =>
  (issue: v.StrictObjectIssue): string =>
    issue.expected === 'never' ? `isn't a key ${what} knows (typo?)` : `${what} must be an object`;

const siteInput = v.strictObject(
  {
    name: plainText(80),
    origin: v.literal(SITE_ORIGIN, `must be exactly ${SITE_ORIGIN}`),
    lang: v.literal('en', 'must be "en"'),
    description: plainText(160),
    intro: paragraphs(10),
    notFound: v.strictObject(
      {
        title: plainText(80),
        body: paragraphs(10),
      },
      objectMessage('notFound'),
    ),
  },
  objectMessage('site.json'),
);

const withTargets = (items: readonly (readonly (string | LinkInput)[])[], origin: string): Paragraph[] =>
  items.map((items) => items.map((item) => (typeof item === 'string' ? item : toLink(item, origin))));

// turns valibot issues into "file: dotted.path: reason" lines
export function issueLines(source: string, issues: readonly v.BaseIssue<unknown>[]): string[] {
  return issues.map((issue) => {
    const path = v.getDotPath(issue);
    return path ? `${source}: ${path}: ${issue.message}` : `${source}: ${issue.message}`;
  });
}

export function parseSite(raw: unknown, source: string): Site {
  const result = v.safeParse(siteInput, raw);
  if (!result.success) throw new ContentError(source, issueLines(source, result.issues));
  const input = result.output;
  return {
    name: input.name,
    origin: input.origin,
    lang: input.lang,
    description: input.description,
    intro: withTargets(input.intro, input.origin),
    notFound: { title: input.notFound.title, body: withTargets(input.notFound.body, input.origin) },
  };
}
