# ADR-0007: Testing and quality gates

Status: accepted (2026-11-30)

## Context

I build and review this site on my own, so the checks are the second pair of eyes. They have to
catch the mistakes that matter here (something inline that the CSP would block, a private detail
in the output, a layout that breaks on a phone, a slow page) before anything deploys, and they
have to run the same way on my machine and in CI. Browser security features behave differently
from engine to engine, so the tests that matter run in real browsers.

## Decision

Unit and tooling tests:

- Vitest in Node. Models, views (rendered to strings) and the build controllers are pure, so they
  need no DOM. There's no DOM emulator at all: client controllers keep their logic in plain
  functions, and their DOM wiring is tested in real browsers instead.
- fast-check property tests for the text and href rules, where hand-picked examples aren't enough.
- Every check I wrote myself (`tooling/`) has fixture tests, including the cases it must refuse.

In real browsers, with Playwright, against the built site served by `tooling/serve.ts`, which
answers the way GitHub Pages does (index pages, the trailing slash redirect, the 404 page with a
404 status, no extra headers):

- Chromium, Firefox and WebKit run the site, security and layout specs. The security spec fails on
  any CSP violation, console error or warning, any request that leaves the origin, a CSP meta that
  isn't second in `<head>`, and a string HTML sink that Trusted Types should have blocked.
- The layout spec checks, at 320, 390, 768, 1280 and 1440 px, in light and dark, with reduced
  motion on and off: no sideways scroll, every heading and paragraph on screen, no running
  animation under reduced motion, and a visible focus outline. It attaches a full-page capture of
  each case to the HTML report, which CI keeps for 7 days. No pixel baselines are committed; visual
  comparison starts in M1, outside git.
- WebKit leaves links out of the Tab order by default, like Safari, so there the focus test focuses
  the link directly and asserts `:focus-visible` and a real outline. Every other engine must reach
  the link with Tab.
- A no-JavaScript project checks the content is complete without the script.
- An accessibility project runs axe-core on every page against the WCAG 2.0, 2.1 and 2.2 A and AA
  rules plus axe's best practices, and fails on any violation.
- `E2E_SKIP=firefox` lets a machine that can't run an engine leave it out locally, and prints that
  it did. CI never sets it, and the workflow policy test fails if it appears there.

On the built files:

- html-validate with its recommended and document presets, plus `no-inline-style`, `require-sri`
  and `require-csp-nonce` as errors. The site never uses nonces, so `require-csp-nonce` turns any
  inline `<script>` or `<style>` into an error.
- `doctype-style` is set to lowercase and `void-style` to self-closing, both still errors. The
  renderer writes `<!doctype html>` and closes void elements with a slash (`<meta ... />`), and
  html-validate's defaults expect the opposite of both. Both forms are valid HTML; what matters is
  one consistent form, so the rules match what the renderer writes and still fail anything written
  by hand the other way.
- `tooling/verify-build.ts` checks every page against the exact page shape, the exact CSP and SRI
  on every script and stylesheet; refuses inline script, style and event handler attributes,
  script URLs (decoded first), source maps, unknown file types, symlinks and active SVG content;
  scans the output for local paths and this machine's details; and holds the size budgets (per
  page: HTML 30 kB, gzipped JS 15 kB, gzipped CSS 25 kB; any file 8 MB; the whole site 150 MB).
  html-validate has no rule for inline event handlers, which is one reason this check exists.
- The internal link check (`pnpm links`) runs offline on every build and fails on any broken path
  or missing anchor. External links are only listed; `pnpm links:external` checks them by hand
  before a release, so other people's servers can't make CI flaky.
- Lighthouse through its Node API, in Playwright's Chromium, three runs per page on mobile and
  desktop settings, judged on the median: performance at least 0.95, accessibility and best
  practices 1, SEO at least 0.9 (not scored for the 404 page, which asks not to be indexed), no
  third-party requests, and transfer budgets for the M0 pages (document 15 kB, script 5 kB,
  stylesheet 10 kB, total 50 kB). Reports stay local; CI keeps them only when a budget fails.
- Every CI job that builds the site again checks its output against the build job's digest. That
  holds the build to being reproducible, and it means the bytes that get tested are the bytes that
  get deployed.

On the repo and its history:

- A leak check over tracked files, the built output and every commit message: the dash family and
  invisible characters (built from code points), local path shapes (drive letters, home folders,
  network shares, mounted drives, file URLs, dev server addresses), and source map references; in
  the built output also HTML comments and generator tags; in commit messages any trailer, a
  trailer-shaped line at the end, and a "generated with" line. Every commit must have one author
  and committer identity with a GitHub noreply address. The check names the file and line, never
  the text it found.
- A secret scan with gitleaks, from its official image by digest, with no network, a read-only file
  system and redacted output, over a mirror clone of the history and over the built site. GitHub's
  own secret scanning and push protection run as well.
- `pnpm audit` at level low (ADR-0004).

How they run: `pnpm check:fast` before every commit, `pnpm check` before anything is handed on, and
CI runs the same checks on every push (ADR-0009).

## Evidence

- `tests/e2e/*.spec.ts`, `playwright.config.ts`, `.htmlvalidate.json`.
- `tests/tooling/verify-build.test.ts`, `check-links.test.ts`, `leak-check.test.ts`,
  `leak-scan.test.ts`, `lighthouse-budgets.test.ts`, `dist-digest.test.ts`, `secrets.test.ts`,
  `serve.test.ts` and `build.test.ts`.
- [html-validate rules](https://html-validate.org/rules/index.html),
  [Playwright emulation](https://playwright.dev/docs/emulation).

## Consequences

- Rejected: jsdom and happy-dom (a fake DOM would test the fake, not the CSP and Trusted Types
  behavior of real engines); vnu-jar (needs Java, and its install script can download one);
  Lighthouse CI (a server and an upload client I don't need, and an upload target that would make
  reports public); a link checker action (network calls on every run).
- Firefox doesn't run on my machine, so CI is the only place it runs, and its result is what
  counts.
- No visual diffs in M0: the layout spec checks structure, and a person looks at the captures.
- Lighthouse is the heaviest dependency in the tree, and only tooling may import it.
- A budget or threshold only moves in its own commit, with the reason and the byte delta in the
  message.
