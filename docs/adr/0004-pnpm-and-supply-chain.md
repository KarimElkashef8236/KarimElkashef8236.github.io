# ADR-0004: pnpm and the supply chain

Status: accepted (2026-11-30)

## Context

Every package in the lockfile runs on my machine during install, build or tests, and on CI
runners during every job. A bad version of any one of them could read my files, change what the
build writes or tamper with a deploy. The site itself only ships three small runtime packages, but
the tools around it bring several hundred. Most of the defense has to happen before a package
version ever lands.

## Decision

- pnpm, at the exact version in `packageManager`, with the install rules in `pnpm-workspace.yaml`:
  no install or build scripts unless reviewed, a seven day minimum age for any version, no
  downgrade from trusted publishing, no transitive dependencies from git or tarball URLs, strict
  engine and package manager checks, and exact versions on `pnpm add`. The rules and their reasons
  are listed in [deps.md](../deps.md#install-rules).
- Every direct dependency, the toolchain, each CI action and each container image gets a written
  review in `docs/deps.md` before it lands: what it is, why it's here, whether it's optional,
  license, security, size and alternatives. Versions are exact.
- `pnpm audit` fails on any advisory, low included. An advisory I can't fix yet gets one entry in
  the audit ignore list, naming one advisory, with its reason and the condition that removes it
  written in its review. Today there's one, reachable only through Lighthouse's own browser driver.
- An override is scoped to the one path that needs it (`'lighthouse>puppeteer-core'`), with its
  reason and removal trigger in the review.
- A fix younger than seven days gets one `minimumReleaseAgeExclude` entry for the exact version and
  a note in its review, and the entry comes out once the version is old enough.
- CI installs with `--frozen-lockfile --ignore-scripts`, with no dependency caches, so every run
  starts from the lockfile alone.
- CI actions are pinned to full commit SHAs and container images to digests (ADR-0009).

## Evidence

- `tests/tooling/pnpm-policy.test.ts`: the workspace file is exactly the reviewed text, the
  toolchain pins agree, every dependency is exact, `package.json` has no lifecycle scripts, and
  the one ignored advisory stays on its reviewed path in the real lockfile (any other dependent of
  the old version fails the test, and so does the ignore without its override).
- `tests/tooling/deps-doc.test.ts`: every direct dependency, the toolchain, every action SHA and
  every image digest in the workflow has a review at the exact version, with all seven points.
- `tests/tooling/workflow-policy.test.ts`: pins, install flags and no caches in CI.
- pnpm's own docs on these settings:
  [dependency resolution](https://pnpm.io/settings/dependency-resolution),
  [build scripts](https://pnpm.io/settings/build), [audit](https://pnpm.io/cli/audit).

## Consequences

- Any change to the install rules is a visible edit of the reviewed text and its test, never a
  quiet tweak.
- A new package costs a review, so I add fewer of them.
- A security fix can wait up to a week for the age gate, unless I take the exclude path on
  purpose.
- Lighthouse is pinned one release back and its browser driver overridden, so a trust downgrade
  further down its tree stays out. The review says when that ends.
