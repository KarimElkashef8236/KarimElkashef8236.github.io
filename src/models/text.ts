import * as v from 'valibot';

// Characters plain text may never hold. Everything here is built from code points, so the
// banned characters themselves never appear in the source.

export type BannedKind = 'control' | 'bidi' | 'hidden' | 'dash';

export interface BannedCharacters {
  readonly kind: BannedKind;
  readonly name: string;
  readonly codePoints: readonly number[];
}

const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

const entry = (kind: BannedKind, name: string, codePoints: readonly number[]): BannedCharacters => ({
  kind,
  name,
  codePoints,
});

export const BANNED_CHARACTERS: readonly BannedCharacters[] = [
  entry('control', 'control character', [...range(0x00, 0x1f), ...range(0x7f, 0x9f)]),
  entry('bidi', 'bidi mark', [0x061c, 0x200e, 0x200f]),
  entry('bidi', 'bidi override', range(0x202a, 0x202e)),
  entry('bidi', 'bidi isolate', range(0x2066, 0x2069)),
  entry('hidden', 'soft hyphen', [0x00ad]),
  entry('hidden', 'combining grapheme joiner', [0x034f]),
  entry('hidden', 'Hangul filler', [0x115f, 0x1160, 0x3164, 0xffa0]),
  entry('hidden', 'Mongolian vowel separator', [0x180e]),
  entry('hidden', 'zero width character', range(0x200b, 0x200d)),
  entry('hidden', 'invisible operator', range(0x2060, 0x2064)),
  entry('hidden', 'byte order mark', [0xfeff]),
  entry('hidden', 'tag character', range(0xe0000, 0xe007f)),
  entry('hidden', 'line or paragraph separator', [0x2028, 0x2029]),
  // the site uses no emoji, so the emoji presentation selector goes too
  entry('hidden', 'variation selector', [...range(0xfe00, 0xfe0f), ...range(0xe0100, 0xe01ef)]),
  entry('dash', 'figure dash', [0x2012]),
  entry('dash', 'en dash', [0x2013]),
  entry('dash', 'em dash', [0x2014]),
  entry('dash', 'horizontal bar', [0x2015]),
  entry('dash', 'two-em dash', [0x2e3a]),
  entry('dash', 'three-em dash', [0x2e3b]),
  entry('dash', 'small em dash', [0xfe58]),
  entry('dash', 'vertical em dash', [0xfe31]),
  entry('dash', 'vertical en dash', [0xfe32]),
];

const BY_CODE_POINT = new Map<number, BannedCharacters>(
  BANNED_CHARACTERS.flatMap((banned) => banned.codePoints.map((cp) => [cp, banned] as const)),
);

const hex = (codePoint: number): string => `U+${codePoint.toString(16).toUpperCase().padStart(4, '0')}`;

const WHY: Record<BannedKind, string> = {
  control: 'plain text has no control characters',
  bidi: 'bidi controls can reorder what a reader sees',
  hidden: 'invisible characters can hide text or break matching',
  dash: "the house style doesn't use the dash family; use a comma, colon or full stop",
};

// null means the text is fine
export function textProblem(value: string): string | null {
  let position = 0;
  for (const ch of value) {
    position += 1;
    const codePoint = ch.codePointAt(0) ?? 0;
    const banned = BY_CODE_POINT.get(codePoint);
    if (banned) {
      return `${banned.name} (${hex(codePoint)}) at position ${String(position)}: ${WHY[banned.kind]}`;
    }
  }
  return null;
}

const allowedCharacters = v.check<string, (issue: v.CheckIssue<string>) => string>(
  (value) => textProblem(value) === null,
  (issue) => textProblem(issue.input) ?? 'has a character plain text can not hold',
);

// a single value such as a name or a title: surrounding spaces are trimmed
export const plainText = (max = 400) =>
  v.pipe(
    v.string('must be text'),
    allowedCharacters,
    v.trim(),
    v.minLength(1, 'must not be empty'),
    v.maxLength(max, `must be at most ${String(max)} characters`),
  );

// a piece of a paragraph next to links: its spaces are part of the sentence, so they're kept
export const inlineText = (max = 400) =>
  v.pipe(
    v.string('must be text'),
    allowedCharacters,
    v.check((value) => value.trim() !== '', 'must hold more than spaces'),
    v.maxLength(max, `must be at most ${String(max)} characters`),
  );
