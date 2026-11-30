# Dependency reviews

Every direct dependency gets a seven-point review here before it lands: what it is, why it's
here, whether it's optional, license, security, size and alternatives. Versions are exact, never
ranges. A test fails if a pinned package has no review at its exact version, or a review is left
behind after a package goes.

## Install rules

These live in pnpm-workspace.yaml, and a test compares that file to the reviewed text byte for
byte.

- No package runs a build or install script unless it's listed in `allowBuilds` after a review
  (`strictDepBuilds`, `dangerouslyAllowAllBuilds: false`). The list is empty today.
- A version must be at least seven days old before it can be installed (`minimumReleaseAge:
  10080`), strictly, and a version without a publish time is refused rather than let through.
- A package can't drop from trusted publishing to a weaker publish method between versions
  (`trustPolicy: no-downgrade`), and transitive dependencies can't come from git or tarball URLs
  (`blockExoticSubdeps`).
- pnpm refuses to install on a Node outside the `engines` range, `>=26.13.1 <27` (`engineStrict`),
  and refuses to run as any pnpm other than the one in `packageManager` (`pmOnFail: error`). The
  exact Node version lives in `.node-version`: CI installs exactly that through setup-node, and the
  test suite fails on any other. Scripts refuse to run on a stale install
  (`verifyDepsBeforeRun: error`).
- `pnpm add` saves exact versions (`savePrefix: ''`), and `pnpm audit` fails on any advisory, low
  included.
- CI installs with `--frozen-lockfile --ignore-scripts` and no cache.
- If a fix I need is younger than seven days, it gets one `minimumReleaseAgeExclude` entry naming
  the exact version, a note in its review here, and the entry comes out once the version is past
  the window.

## How this was measured

Checked on 2026-11-30. Security: `pnpm audit` on the installed tree, plus the GitHub advisory
database queried for each exact version. Size: the package plus everything it pulls in, counted
from pnpm-lock.yaml across every platform (optional native binaries for other systems count too),
and the unpacked size from the npm registry. Install scripts: the registry metadata for the exact
version.

## node 26.13.1 (toolchain)

- What: the JavaScript runtime for the build, the tests and the tools.
- Why: 26.13.1 is the current release of the Node 26 LTS line and a security release
  ([release post](https://nodejs.org/en/blog/release/v26.13.1)). CI and the local server both run
  the code it fixes.
- Optional: no.
- License: MIT.
- Security: installed from the official Windows MSI. Its SHA-256
  `0398ced8446e119478c724d1aa37c5afd6aa1a76fceab12787eb9714c5ed8b45` matches
  [SHASUMS256.txt](https://nodejs.org/dist/v26.13.1/SHASUMS256.txt), that file's signature checks
  out against a key listed as a Node releaser in the Node README, and the MSI's Authenticode
  signature is valid (OpenJS Foundation). CI gets the same version from `.node-version` through
  actions/setup-node.
- Size: one runtime, not an npm package.
- Alternatives: 26.13.0 (missing these fixes); Node 24 LTS (older, and the tooling here leans on
  Node 26 running TypeScript files directly).

## pnpm 11.29.0 (toolchain)

- What: the package manager.
- Why: it can block install scripts, hold back versions younger than a week and refuse trust
  downgrades, which is the install hardening above. 11.29.0 is the newest release on the 11 line;
  11.28.13 fixed `pnpm audit` dropping some advisories and a case where the release age and trust
  checks were skipped ([changelog](https://github.com/pnpm/pnpm/blob/main/pnpm/CHANGELOG.md)).
- Optional: no.
- License: MIT.
- Security: the npm tarball's sha512 matches the registry's integrity value
  (`sha512-2RP5s3zV/meABS6Al3Ttq7e9z2mm5tm4/Ts4vAUvqKfYkbbCAaOPtQSgf/zi5ejCYu9U+49X22LyLTU6MLyKlg==`),
  and `npm audit signatures` verifies its registry signature and provenance attestation. Installed
  globally from that tarball with scripts off. The package has no install scripts.
- Size: one package, no dependencies.
- Alternatives: pnpm 12 (a new major, its own reviewed change later); npm (no build-script
  allowlist or trust-downgrade check).

## valibot 1.5.0 (runtime)

- What: schema validation for the content files.
- Why: every file in `content/` is checked against a strict schema before anything renders, and
  each problem comes back with its dotted key path, which the build prints next to the file name.
- Optional: no.
- License: MIT.
- Security: no install scripts and no dependencies (TypeScript is an optional peer for its types).
  `pnpm audit` clean, no GitHub advisories for 1.5.0. It runs at build time only; nothing from it
  reaches the browser.
- Size: 1 package, about 1.9 MB unpacked, mostly separate builds and types; the build only loads
  the pieces it imports.
- Alternatives: zod (larger, fewer tree-shaking options); ajv with JSON Schema (compiles validators
  with `new Function`, which this repo bans); hand-written checks (no consistent key paths in
  errors).

## preact 11.0.1 (runtime)

- What: a small UI library; here only its JSX runtime and types.
- Why: views are Preact function components rendered to HTML strings at build time. No Preact
  code is shipped to the browser.
- Optional: no, the views are written against it.
- License: MIT.
- Security: no install scripts and no dependencies. `pnpm audit` clean, no GitHub advisories for
  11.0.1. It declares preact-render-to-string as a peer, which is pinned below. 11.2.0 is out; moving
  to it is its own reviewed change.
- Size: 1 package, about 620 kB unpacked across its builds.
- Alternatives: a hand-written template layer (I'd own escaping); a full site framework with its
  own router and build, which brings a much larger dependency tree.

## preact-render-to-string 6.8.3 (runtime)

- What: renders Preact components to an HTML string.
- Why: every page is rendered once at build time and written as static HTML.
- Optional: no.
- License: MIT.
- Security: no install scripts and no dependencies (preact is a peer). `pnpm audit` clean, no
  GitHub advisories for 6.8.3. It escapes text and attribute values and drops attributes that start
  with `on`, but passes `dangerouslySetInnerHTML` through raw, turns a style object into an
  attribute and doesn't check URL schemes; lint bans and the href rules close those gaps
  (ADR-0006, ADR-0003). The view tests prove the escaping.
- Size: 1 package, about 1.1 MB unpacked across its builds.
- Alternatives: a hand-written renderer (more code to get escaping right).

## typescript 6.0.3 (dev)

- What: the type checker, and the compiler that emits the build pipeline.
- Why: strict types across every layer, per-layer configs that keep DOM and Node globals out of the
  pure code, and `tsc` turns the TSX build pipeline into JavaScript Node can run.
- Optional: no.
- License: Apache-2.0.
- Security: no install scripts, no dependencies. `pnpm audit` clean, no GitHub advisories for 6.0.3.
- Size: 1 package.
- Alternatives: TypeScript 7.0 (the native port; dependency-cruiser and typescript-eslint don't
  support it yet); tsx or esbuild for emit (a native binary with an install script).

## @types/node 26.6.5 (dev)

- What: type definitions for Node's APIs.
- Why: the platform layer, the tooling and the tests are typechecked against Node 26.
- Optional: no, typecheck needs it.
- License: MIT.
- Security: types only, no runtime code, no install scripts. `pnpm audit` clean, no GitHub
  advisories for 26.6.5.
- Size: 2 packages (itself and undici-types), about 2.5 MB unpacked.
- Alternatives: none worth having; hand-written declarations would drift.

## vitest 5.0.5 (dev)

- What: the unit test runner.
- Why: runs TypeScript and TSX tests straight through Vite's transform, in a plain Node environment
  with no DOM emulator.
- Optional: no.
- License: MIT.
- Security: no install scripts. `pnpm audit` clean, no GitHub advisories for 5.0.5.
- Size: 69 packages including vite and its per-platform binaries, about 2.8 MB unpacked for vitest
  itself, 13 direct dependencies.
- Alternatives: node:test (no TSX transform, so tests would need a compile step first); Jest
  (heavier, and TypeScript needs extra transforms).

## fast-check 4.10.2 (dev)

- What: property-based testing.
- Why: the href and plain text rules are tested over generated inputs (any string, any banned
  character anywhere), not only hand-picked examples.
- Optional: yes, but the generated cases catch what examples miss.
- License: MIT.
- Security: no install scripts. `pnpm audit` clean, no GitHub advisories for 4.10.2. Tests only.
- Size: 2 packages (itself and pure-rand 8.4.2, MIT), about 1.5 MB unpacked.
- Alternatives: example tests only.

## html-validate 11.21.1 (dev)

- What: an HTML validator that runs offline in Node.
- Why: every rendered page is validated in the unit tests and again over the built site.
  `require-csp-nonce` turns any inline `<script>` or `<style>` into an error (the site never uses
  nonces), `no-inline-style` catches style attributes, and `require-sri` catches a stylesheet or
  script without integrity.
- Optional: no, it's one of the build gates.
- License: MIT.
- Security: no install scripts. `pnpm audit` clean, no GitHub advisories for 11.21.1. Pure
  JavaScript, no Java. It's the newest 11.x older than seven days at install time (11.22 and later
  are younger).
- Size: 13 packages of its own (ajv and a few small helpers), 6 direct dependencies, about 11 MB
  unpacked including its bundled element metadata and schemas. Its optional vitest peer is already
  here.
- Alternatives: the Nu HTML Checker (vnu-jar, needs Java, and its install can download a JRE).

## @playwright/test 1.64.1 (dev)

- What: the end-to-end test runner and browser automation.
- Why: the built site is checked in real Chromium, Firefox and WebKit under the real CSP: content,
  404 status, keyboard focus, zoom and reflow, no CSP violations or console errors, Trusted Types,
  and a layout check at every review width with captures for a human look.
- Optional: no, it's one of the gates.
- License: Apache-2.0.
- Security: no install scripts. `pnpm audit` clean, no GitHub advisories for 1.64.1. The browsers
  aren't npm packages: `playwright install` downloads them from Playwright's own CDN into the user
  cache, outside the repo. CI runs the tests inside the official Playwright image pinned by digest,
  which already holds the matching browsers. The lockfile holds exactly one playwright-core
  (1.64.1).
- Size: 3 packages (@playwright/test, playwright, playwright-core), about 14 MB unpacked, nearly
  all of it playwright-core.
- Alternatives: WebdriverIO or Cypress (heavier, and Cypress has no WebKit); a DOM emulator such as
  jsdom (no real layout, CSP or Trusted Types).

## @axe-core/playwright 4.13.0 (dev)

- What: runs the axe accessibility engine inside a Playwright page.
- Why: every page is audited against WCAG 2.0 to 2.2 A and AA plus best practices, in light and dark,
  with zero violations allowed.
- Optional: no, accessibility is a gate.
- License: MPL-2.0 (axe-core is MPL-2.0 as well). Used only as a test tool, unmodified, so the
  file-level copyleft never touches the site's code.
- Security: no install scripts. `pnpm audit` clean, no GitHub advisories for 4.13.0. Its
  playwright-core peer resolves to the same 1.64.1. axe runs fine under the site's Trusted Types
  policy.
- Size: 2 packages (itself and axe-core 4.13.0), about 3.2 MB unpacked, mostly axe-core.
- Alternatives: Lighthouse's accessibility category (a subset of the same axe rules); pa11y
  (brings Puppeteer and its own Chromium).

## lighthouse 13.5.0 (dev)

- What: Google's page quality auditor, driven through its Node API by `tooling/lighthouse.ts`.
- Why: the performance, accessibility, best practice and SEO scores plus byte budgets for every
  page, three runs each on mobile and desktop settings, checked on the median. Reports go to a
  git-ignored folder; CI keeps them as a 7-day run artifact only when a budget fails. Nothing is
  sent to an outside service.
- Optional: no, Lighthouse budgets are one of the gates.
- License: Apache-2.0.
- Security: no install scripts, published with build provenance. `pnpm audit` and the GitHub
  advisory database list nothing for 13.5.0 itself. Only tooling imports it, and it drives
  Playwright's own Chromium against localhost. 13.6.0 is newer but can't be installed under the
  install rules: every puppeteer-core it accepts pins a chromium-bidi from a new release line
  that comes from a different npm account without build provenance, which the trust-downgrade
  rule refuses (see the override below).
- Advisory accepted: GHSA-mrhx-c7xc-m3w5 (zod below 4.6.6 can exhaust memory validating an
  oversized collection) reaches the tree through lighthouse, puppeteer-core and chromium-bidi,
  whose zod 3 line has no fix. It is the one entry in `audit.ignore`, accepted because it is dev
  and CI only and the code is unreachable: puppeteer-core loads chromium-bidi only for WebDriver
  BiDi, and Lighthouse connects over the Chrome DevTools Protocol. Remove the ignore when the
  puppeteer-core override goes, or when zod in that subtree reaches 4.6.6 or later, whichever
  comes first.
- Size: 114 packages, the largest part of the dev tree; about 19 MB unpacked for lighthouse.
- Alternatives: Lighthouse CI (about three times the packages, a server and an upload client, and
  a public upload target); WebPageTest or PageSpeed Insights (remote services, and the site isn't
  public until it ships).

## Override: lighthouse>puppeteer-core 25.12.0

- What: pnpm-workspace.yaml pins the puppeteer-core inside Lighthouse to 25.12.0, within
  Lighthouse 13.5.0's own range.
- Why: puppeteer-core 25.12.0 is the last release on chromium-bidi 17.0.2, which was published
  from GitHub Actions with build provenance. From 25.13.0 on, puppeteer-core pins chromium-bidi
  from a newer line (the 157.0 numbering, since 2026-09-30) that is published from a different
  npm account with no provenance. That may well be a legitimate move, but it is exactly the
  change the trust policy exists to stop, and the policy stays as it is.
- Optional: only while Lighthouse needs it.
- License: Apache-2.0 (puppeteer-core and chromium-bidi).
- Security: scoped to Lighthouse's subtree, so nothing else is pinned. Both packages carry build
  provenance and have no advisories of their own. In this version puppeteer-core loads
  chromium-bidi only for the WebDriver BiDi protocol; Lighthouse uses the Chrome DevTools
  Protocol, so that code doesn't run here.
- Size: no change in package count.
- Alternatives: allowing the trust downgrade for one package (weakens the policy; not done without
  my explicit OK); dropping Lighthouse (it's a gate). Revisit when chromium-bidi's new line ships
  with provenance, or when a Lighthouse fix needs a newer puppeteer-core.

## prettier 3.9.10 (dev)

- What: the code formatter.
- Why: one style everywhere without arguing about it, checked in CI.
- Optional: yes in principle, but the format check is one of the gates.
- License: MIT.
- Security: no install scripts, no dependencies. `pnpm audit` clean, no GitHub advisories for 3.9.10.
- Size: 1 package.
- Alternatives: Biome or dprint (native binaries, and Biome's lint overlaps with ESLint).

## vite 8.3.8 (dev)

- What: the bundler for the browser code and the stylesheet, and the transform Vitest runs on.
- Why: it bundles the small client controllers and the CSS into hashed files that the build links
  with SRI. It's also a required peer of Vitest, so it's pinned directly to keep exactly one vite in
  the lockfile.
- Optional: no.
- License: MIT.
- Security: no install scripts in vite, rolldown or lightningcss; the native parts come as
  prebuilt optional packages per platform. `pnpm audit` clean, no GitHub advisories for 8.3.8.
- Size: 49 packages, most of them per-platform binaries of rolldown and lightningcss (only the ones
  for the current system get installed), 5 direct dependencies, about 2.4 MB unpacked for vite.
- Alternatives: Rolldown on its own (vite is already here for Vitest); tsc output plus copying the
  CSS by hand (no hashing or bundling).

## dependency-cruiser 18.7.0 (dev)

- What: checks the import graph of `src` against rules.
- Why: it enforces the layers in ADR-0003 (per-layer allowlists, type-only model imports, no
  cycles, no orphans, no dev dependencies in site code) and reads `.ts` and `.tsx` directly.
- Optional: no, it's one of the three layer checks.
- License: MIT.
- Security: no install scripts. `pnpm audit` clean, no GitHub advisories for 18.7.0. It only runs
  locally and in CI, never in the site. It uses the TypeScript compiler already in the tree and
  supports TypeScript below 7.
- Size: 43 packages, about 1 MB unpacked, 18 direct dependencies (an acorn parser family,
  enhanced-resolve, commander and small helpers).
- Alternatives: ESLint import plugins (eslint-plugin-boundaries plus eslint-plugin-import cover most
  of this as two more plugins with their own trees); madge (cycles only).

## eslint 10.15.0 (dev)

- What: the linter.
- Why: it carries the layer and security bans in ADR-0006 and runs typescript-eslint's typed rules.
- Optional: no.
- License: MIT.
- Security: no install scripts. `pnpm audit` clean, no GitHub advisories for 10.15.0. It's newer
  than the 10.13 line on purpose: 10.13 depends on minimatch 10, which has a denial of service
  advisory (GHSA-g3hv-75wg-m249) fixed only in minimatch 11.0.1. 10.15.0 depends on minimatch 11,
  and the lockfile holds no other minimatch. Its optional peer jiti (for TypeScript config files)
  isn't installed because the config is plain JavaScript.
- Size: 80 packages, about 3 MB unpacked, 30 direct dependencies.
- Alternatives: Biome or oxlint (native binaries, and the bans here are AST selectors written for
  ESLint's `no-restricted-syntax`).

## @eslint/js 10.0.1 (dev)

- What: ESLint's recommended rules as a flat config object.
- Why: the baseline rule set every file gets.
- Optional: yes, the same rules could be listed by hand, but this keeps them in step with ESLint.
- License: MIT.
- Security: no install scripts, no dependencies (eslint is a peer). `pnpm audit` clean, no GitHub
  advisories for 10.0.1.
- Size: 1 package, about 16 kB unpacked.
- Alternatives: listing the recommended rules by hand.

## typescript-eslint 8.73.0 (dev)

- What: the TypeScript parser and rules for ESLint.
- Why: typed rules (`strictTypeChecked`), separate type imports, exhaustive switches and the typed
  version of `no-implied-eval`.
- Optional: no.
- License: MIT.
- Security: no install scripts. `pnpm audit` clean, no GitHub advisories for 8.73.0. Like eslint,
  it moved to minimatch 11 (same advisory as above). Its TypeScript peer range ends below 6.1, which
  is one reason TypeScript stays at 6.0.3.
- Size: 98 packages counting its eslint and typescript peers, 4 direct dependencies (parser,
  plugin, utils and typescript-estree), about 43 kB unpacked for the wrapper.
- Alternatives: none for typed linting of TypeScript in ESLint.

## globals 17.13.0 (dev)

- What: a data package that says which global variables each JavaScript runtime defines (the
  browser, Node, each ES edition).
- Why: the plain JavaScript config files get Node's globals, and the pure layers' ban list is
  built from it (every browser and Node global that the language itself doesn't define).
- Optional: yes, but listing globals by hand drifts.
- License: MIT.
- Security: data only, no install scripts, no dependencies. `pnpm audit` clean, no GitHub
  advisories for 17.13.0.
- Size: 1 package, about 257 kB unpacked.
- Alternatives: declaring the handful of globals by hand.

## CI actions and container images

Every action in `.github/workflows/ci.yml` is pinned to a full commit SHA, and every container
image to a digest. Each SHA was resolved from its release tag through the GitHub API on
2026-11-30 and matched the reviewed value. A test fails if CI uses an action or image without a
review here at that exact pin.

## actions/checkout 3d3c42e5aac5ba805825da76410c181273ba90b1 (action)

- What: checks out the repo in each CI job. Release v7.0.1, 2026-07-20.
- Why: every job needs the source.
- Optional: no.
- License: MIT.
- Security: GitHub's own action. Used with `persist-credentials: false`, so the token isn't left
  in the git config for later steps.
- Size: one JavaScript action on the runner's Node 24.
- Alternatives: a hand-written `git clone` step (needs the token handled by hand).

## actions/setup-node 949feb2413d6458794dcd2491c4babbbce0c15c1 (action)

- What: installs the Node version named in `.node-version`. Release v7.1.0, 2026-10-08.
- Why: CI runs exactly the Node version the repo pins.
- Optional: no.
- License: MIT.
- Security: GitHub's own action. Used with `package-manager-cache: false` and no `cache` input,
  so nothing is restored from a cache another run wrote.
- Size: one JavaScript action on the runner's Node 24.
- Alternatives: the Node that ships in the container image (a different version than the pin).

## pnpm/action-setup 73e46992e05b19abd31f2f3c20e0e7370d762115 (action)

- What: installs the pnpm version named in `packageManager`. Release v6.1.1, 2026-11-03.
- Why: CI runs exactly the pnpm version the repo pins, with its install hardening.
- Optional: no.
- License: MIT.
- Security: maintained by the pnpm team. Used without `run_install` and without `cache`; the
  install is a separate `pnpm install --frozen-lockfile --ignore-scripts` step.
- Size: one JavaScript action on the runner's Node 24.
- Alternatives: Corepack (being removed from Node); `npm install -g pnpm` in a run step.

## actions/upload-artifact cf430e030ddbb5b0abf93d22962f4752f3646cd9 (action)

- What: keeps the Playwright report (and the Lighthouse reports when that job fails) as a run
  artifact. Release v7.0.2, 2026-10-07.
- Why: the report holds the layout captures for a human look at each run.
- Optional: yes, but then nobody sees the captures.
- License: MIT.
- Security: GitHub's own action. Kept for 7 days at most, only report folders, no hidden files.
  The reports show this site's own pages only.
- Size: one JavaScript action on the runner's Node 24.
- Alternatives: none built in.

## actions/upload-pages-artifact fc324d3547104276b827a68afc52ff2a11cc49c9 (action)

- What: packs `dist` as the Pages artifact. Release v5.0.0, 2026-04-10.
- Why: the deploy job publishes exactly the dist the build job verified.
- Optional: no, Pages deploys from this artifact.
- License: MIT.
- Security: GitHub's own action. It leaves out `.git`, `.github` and every dotfile, keeps the
  artifact for 1 day, and calls actions/upload-artifact pinned by SHA itself, at
  `bbbca2ddaa5d8feaa63e36b76fdaad77386f024f` (its v7.0.0, read from this release's action.yml), so
  SHA pinning holds all the way down. A repo setting that allows only listed actions has to list
  that nested pin too.
- Size: a composite action (tar plus the nested upload).
- Alternatives: none for Pages deploys from Actions.

## actions/deploy-pages 368f82528645a54fb793d4d04e342629a3f51346 (action)

- What: deploys the Pages artifact to GitHub Pages. Release v5.0.1, 2026-09-01.
- Why: the only step that publishes the site, and the only job with `pages: write` and
  `id-token: write`.
- Optional: no.
- License: MIT.
- Security: GitHub's own action. It runs only on main, after every check, in the `github-pages`
  environment, which only accepts main.
- Size: one JavaScript action on the runner's Node 24.
- Alternatives: the legacy branch publisher (publishes the repo as it is, with no checks).

## mcr.microsoft.com/playwright v1.64.1-noble@sha256:2f05f8a734509a7b3f26a912639488ee08f58a7b292d14d62271bcff9038768f (image)

- What: Microsoft's official Playwright image on Ubuntu 24.04 with the matching browsers.
- Why: the build, e2e and Lighthouse jobs run inside it, so the browsers match @playwright/test
  1.64.1 exactly and the build has a browser when it needs one.
- Optional: no.
- License: Apache-2.0 (Playwright); the browsers carry their own licenses.
- Security: pinned by digest, read with `docker buildx imagetools inspect` without pulling. The
  jobs run it as user 1001 (not root), never privileged.
- Size: a large image (the three browsers and their system libraries), pulled once per job.
- Alternatives: installing browsers on the bare runner each run (slower, and their system
  libraries drift with the runner image).

## ghcr.io/gitleaks/gitleaks v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f (image)

- What: the official gitleaks image, a secret scanner.
- Why: scans the whole git history and the built site for keys and tokens, in CI and on any
  machine with Docker (`pnpm secrets`).
- Optional: GitHub's own secret scanning and push protection cover pushes; this also covers the
  built output and runs before anything is pushed.
- License: MIT.
- Security: pinned by digest. It runs with no network, a read-only root file system and
  read-only mounts of a mirror clone and of dist, never the working tree, and its output is
  redacted. gitleaks is feature-complete and gets security fixes only; its successor gets a look
  once its next major is stable.
- Size: a small Alpine-based image.
- Alternatives: gitleaks-action (its own license terms, a license check that calls out to a third
  party, and an unchecked binary download); trufflehog (AGPL, heavier).
