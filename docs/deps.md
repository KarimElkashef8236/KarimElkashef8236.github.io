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
- Node and pnpm must match the pins exactly (`engineStrict`, `pmOnFail: error`), and scripts refuse
  to run on a stale install (`verifyDepsBeforeRun: error`).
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

- What: lists of global names per environment.
- Why: the plain JavaScript config files get Node's globals.
- Optional: yes, but listing globals by hand drifts.
- License: MIT.
- Security: data only, no install scripts, no dependencies. `pnpm audit` clean, no GitHub
  advisories for 17.13.0.
- Size: 1 package, about 257 kB unpacked.
- Alternatives: declaring the handful of globals by hand.
