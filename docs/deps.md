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
