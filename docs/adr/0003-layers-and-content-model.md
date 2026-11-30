# ADR-0003: MVC layers, the content model, and how both are enforced

Status: accepted (2026-11-30)

## Context

Everything on the site comes from data files in `content/`. I want three things to stay true as
the site grows: content is checked before anything renders, markup can't do anything surprising,
and the code that reaches the browser stays tiny. A layering rule written in a doc drifts the first
time it's inconvenient, so each rule needs a tool that fails the build when it's broken, and a test
that proves the tool still catches it.

## Decision

The code under `src/` is split into layers, and dependencies only point one way.

- `src/models`: content types and validation with valibot. Pure: no DOM, no Node, no file system.
- `src/views`: Preact function components rendered to strings at build time. They get everything
  they show as props, import model types only, and never load data.
- `src/controllers/site`: build-time routing, page assembly and the Content Security Policy. Pure.
- `src/controllers/client`: small browser controllers that enhance markup a view already produced.
  They never render markup. This is the only code that ships to the browser.
- `src/platform`: file system, hashing and reading the bundler's manifest. Model types only.
- `src/main.ts`: the one place the layers meet.

The content model:

- Content is plain JSON, validated with strict objects, so a typo'd key fails instead of being
  ignored.
- Short copy is structured inline text: a paragraph is a list of plain strings and links, with a
  text piece between any two links so they never run together. There's no Markdown or raw HTML
  path in the short copy at all.
- Text is length-limited and rejects control characters, bidi controls, hidden characters
  (including variation selectors, so no emoji) and the dash family the house style avoids. A
  single value such as a name or a title is trimmed. A piece of a paragraph keeps its spaces,
  since the space before a link is part of the sentence, but it can't be blank. Markup characters
  are kept as they are; escaping is the view's job.
- A link has `text`, `href` and an optional `download` file name. The build adds
  `target: internal | external | mailto`. The name `kind` is kept free for an authored link kind
  later.
- An href is printable ASCII and one of: an https URL with a plain host name, an optional port and
  no user name or password; a single-address `mailto:`; or a site path starting with one slash.
  Everything else fails, including `javascript:` in any spelling. The https form is checked with a
  strict pattern rather than a URL parser, since the pure layers have no `URL` global and a lenient
  parser accepts more than a portfolio link needs.
- `parseContent(files, buildDate)` takes every content file as a map of path to parsed value and
  runs the parser registered for each path. It has a place for checks across files, which stays
  empty until there's more than one kind of file. Every error names the file and the dotted key
  path.
- Dates are strings (`YYYY-MM-DD`, `YYYY-MM`), never `Date` objects, so no time zone can shift a
  day. The build date is passed in, so the models stay pure and two builds of the same content give
  the same bytes.

Three independent checks enforce the layers:

1. ESLint blocks per layer (ADR-0006). In the pure layers every browser and Node global that
   isn't part of the language is banned (the list comes from the pinned `globals` package), and
   so is `globalThis` itself. `declare` is banned there too, since an ambient declaration could
   bring a global back under a local name the globals ban can't see. Node and out-of-layer imports
   are banned as well. The security bans apply everywhere in `src`. This is what keeps `document`,
   `localStorage` or `process` out of the pure layers.
2. dependency-cruiser (`.dependency-cruiser.cjs`). One allowlist rule per layer, plus named rules:
   views and platform see models as types only, site code never imports tests or tooling, unit
   tests next to the code only share helpers from `tests/support`, nothing imports a test file, no
   cycles, nothing unresolvable, no dev dependencies in site code, Node builtins only in platform
   and the build entry, and no orphan modules.
3. The compiler, per layer. `tsconfig.pure.json` covers models, views and site controllers with
   the ES library and no ambient types, which keeps Node's types out. It can't keep the DOM out on
   its own: Preact's JSX types pull the DOM library into any program that renders JSX, so the DOM
   ban rests on ESLint. `tsconfig.client.json` adds the DOM for client controllers only.
   `tsconfig.node.json` covers platform, the build entry, tests, tooling and config files.

## Evidence

- `tests/tooling/boundaries.test.ts` runs dependency-cruiser over one tiny source tree per rule in
  `tooling/lint-fixtures/boundaries/`. The folder names must equal the rule names, the `clean` tree
  must report nothing, and every other tree must trip its own rule and nothing else.
- dependency-cruiser's
  [rules reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md)
  for `dependencyTypesNot: ['type-only']`, `orphan` and `circular`.

## Consequences

- Letting a layer use a new package is a one-line allowlist change, and the clean fixture tree
  grows to cover it.
- Unit tests sit next to the code they test, but a test file can't become a dependency of anything.
- Views can't fetch or compute their own data. That's more props to pass, and it's deliberate.
