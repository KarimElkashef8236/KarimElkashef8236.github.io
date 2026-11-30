# Writing content

Everything the site says lives in JSON files under `content/`. The build reads them, checks them
against the models in `src/models/`, and refuses to build if anything is off. Nothing on a page is
written in a view, so changing the words never means touching code.

## Checking a change

- `pnpm test` parses every file under `content/` as part of the unit tests, so a broken file fails
  the tests, not just the build.
- `pnpm build` does the same check and then builds. A failed check leaves the last good `dist/`
  alone.
- Each problem comes back as one line, `file: path.to.the.value: what's wrong`. For example, a bad
  link in the second piece of the first intro paragraph reads
  `content/site.json: intro.0.1.href: must be an https URL, a mailto: address or a site path starting with /`.

## General rules

- Every object is strict: a key the model doesn't know is an error, so a typo can't be silently
  ignored.
- Short copy is structured, not Markdown or HTML. A paragraph is a list of pieces, and each piece is
  either plain text or a link object. There's no way to put markup into the short copy.
- Characters like `<`, `>` and `&` are kept exactly as typed. The views escape them when they
  render, so they show up as text.

## `content/site.json`

- `name`: my name as it appears on the site. Plain text, up to 80 characters.
- `origin`: must be exactly `https://karimelkashef8236.github.io`. Links to that origin count as
  internal.
- `lang`: must be `"en"`.
- `description`: the page description search engines and link previews show. Plain text, up to 160
  characters.
- `intro`: the home page text, 1 to 10 paragraphs.
- `notFound`: the 404 page.
  - `title`: its heading and page title. Plain text, up to 80 characters.
  - `body`: 1 to 10 paragraphs.

## Paragraphs

A paragraph is a list of 1 to 20 pieces. A text piece keeps its spaces, because the space before a
link is part of the sentence, but it can't be empty or only spaces. Up to 400 characters a piece.
Two links can't sit next to each other: put a text piece between them, such as `", "` or
`" and "`, so they don't run together on the page.

```json
[
  "Meanwhile, my code lives on ",
  { "text": "GitHub", "href": "https://github.com/KarimElkashef8236" },
  "."
]
```

## Plain text

Single values like `name` and `title` are trimmed and can't be empty. All text, single values and
paragraph pieces alike, refuses these characters, and the error names the character and its
position:

- Control characters: control character (U+0000 to U+001F and U+007F to U+009F). Plain text has
  no use for them.
- Bidi controls, which can reorder what a reader sees: bidi mark, bidi override, bidi isolate.
- Invisible characters, which can hide text or break matching: soft hyphen, combining grapheme
  joiner, Hangul filler, Mongolian vowel separator, zero width character, invisible operator, byte
  order mark, tag character, line or paragraph separator, variation selector. Variation selectors
  include the one that turns a character into an emoji, and the site uses no emoji.
- The dash family, which the house style doesn't use: figure dash, en dash, em dash, horizontal
  bar, two-em dash, three-em dash, small em dash, vertical em dash, vertical en dash. A comma, a
  colon or a full stop does the job instead. The plain hyphen is fine.

## Links

A link is `{ "text": ..., "href": ... }`, with an optional `download`.

- `text`: plain text, up to 120 characters.
- `href`: printable ASCII with no spaces or backslashes (percent-encode anything else), and one of:
  - an `https://` URL with a plain host name, an optional port, path, query or fragment, and no
    user name or password;
  - `mailto:` with exactly one address and nothing after it;
  - a path on this site starting with `/` (but not `//`, which would leave the site).
- `download`: a plain file name with an extension, up to 100 characters, such as
  `Name_Resume.pdf`. The browser saves the file under that name.

The build works out where each link goes (`internal`, `external` or `mailto`). Links that leave the
site get `rel="noopener noreferrer"`, and no link opens a new tab. The key `kind` is kept free for
a kind of link I set by hand later (a repo, a release, a store page, a video).

## Dates

Dates are strings, never parsed into a time zone: a day is `YYYY-MM-DD` and a month is `YYYY-MM`.
They're checked as real calendar dates.

## What M1 adds

- Projects, each in its own folder under `content/projects/<slug>/`, with its media in a `media/`
  folder next to it.
- A project's status is one of `building`, `shipped`, `paused` or `finished`, and the word in the
  file is the word on the page.
- Each image or video records only that it passed the privacy pass and when:
  `"privacy": { "reviewed": "YYYY-MM-DD" }`. What was cropped or redacted stays out of the repo.
- Media follows [ADR-0010](adr/0010-media-pipeline.md): originals never enter the repo, and only
  what the site serves gets committed, each file after a privacy pass.
- Resume and timeline files, with the same strict rules as everything here.
