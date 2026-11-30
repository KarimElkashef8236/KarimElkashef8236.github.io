# ADR-0005: Node 26 and TypeScript 6

Status: accepted (2026-11-30)

## Context

The build, the tests and every tool run on Node, and all of the code is TypeScript. I want one
runtime version everywhere (my machine, CI and the containers CI uses), as few build steps as
possible, and a compiler that every tool in the chain actually supports.

## Decision

- Node 26 LTS at an exact version, kept in `.node-version` (26.13.1 today). `package.json`
  `engines` allows only that major from that patch on, pnpm refuses anything outside it, CI
  installs exactly the `.node-version` value, and a test fails on any other running version.
  26.13.1 is a security release; its fixes are in HTTP and TLS code that CI and the local server
  both run ([release post](https://nodejs.org/en/blog/release/v26.13.1)).
- Tooling scripts are plain `.ts` with no JSX and run directly on Node's type stripping, so there's
  no runner package and no compile step for them.
- The site pipeline has `.tsx` views, which Node can't run
  ([Node docs](https://nodejs.org/api/typescript.html)). `tsc -p tsconfig.site.json` emits it to
  `.build/site/` with `rewriteRelativeImportExtensions`, and Node runs the output. One compiler
  does both the type check and the emit.
- TypeScript 6.0.3, not 7. TypeScript 7 is out
  ([npm](https://registry.npmjs.org/typescript/latest)), but typescript-eslint and
  dependency-cruiser don't support it yet. I move when both do, as its own reviewed change.
- Each layer has its own tsconfig (`tsconfig.pure.json`, `tsconfig.client.json`,
  `tsconfig.node.json`, plus `tsconfig.site.json` for the emit), so each one gets exactly the
  library types it may use: the browser script gets the DOM, the tooling gets Node, the pure
  layers get neither as far as the compiler can manage (ADR-0003 explains where it can't, and how
  the lint rules close that gap).

## Evidence

- `tests/tooling/pnpm-policy.test.ts`: `.node-version` agrees with `engines`, and the running Node
  is the pinned one.
- `pnpm typecheck` runs the three checking configs; `pnpm build:site` runs the emitting one.
- The deps.md reviews for node, typescript and @types/node record where each came from and how
  it was checked.

## Consequences

- Rejected: a TypeScript runner package for the pipeline (it would pull in a bundler with its own
  install script) and Vite's server-side build (a second Vite mode to own for no gain).
- Moving to Node 28 or TypeScript 7 is a deliberate change with new reviews, not a drift.
- Tooling relies on Node 26 type stripping, so an older Node can't run it at all.
