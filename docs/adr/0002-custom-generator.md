# ADR-0002: A small static generator of my own, on Preact SSR, valibot and Vite

Status: accepted (2026-11-30)

## Context

What the build has to give me: layers a linter can hold to (ADR-0003), content checked against a
schema before anything renders, no JavaScript in the browser unless a page needs it, a meta tag
CSP with nothing inline (ADR-0008), room for an image and video pipeline, and as few packages as I
can manage, since every one of them runs on my machine.

I compared Astro 7, Eleventy 3, SvelteKit 3 (static adapter, client rendering off) and writing a
small generator myself.

## Decision

I write the generator.

- Views are Preact function components rendered to HTML strings at build time with
  preact-render-to-string. Preact itself never ships to the browser.
- Content is JSON, validated with valibot.
- `tsc -p tsconfig.site.json` compiles the build pipeline into `.build/site/` and Node runs it.
  Node can strip types from `.ts` files but can't run `.tsx`, so compiling keeps one compiler for
  both checking and output. Tooling scripts have no JSX and run on Node's type stripping directly.
- Vite does one job: it bundles and hashes the browser script and the stylesheet.

## Evidence

- Every layer is `.ts` or `.tsx`, which ESLint and dependency-cruiser read. Astro's `.astro`
  components and Eleventy's Nunjucks or Liquid templates are outside what those tools check.
  Eleventy could run templates compiled from `.tsx`, but would add about 110 packages and is in
  the middle of a rename ([post](https://www.11ty.dev/blog/build-awesome/)).
- Nothing gets inlined: the views write every byte of HTML, and Vite inlines nothing
  (`assetsInlineLimit: 0`, no module preload polyfill). `tooling/verify-build.ts` checks every
  build for inline script, inline style and event handler attributes. Astro reaches a strict CSP
  by hashing the inline code it generates
  ([config reference](https://docs.astro.build/en/reference/configuration-reference/)), and so
  does SvelteKit ([configuration](https://svelte.dev/docs/kit/configuration)).
- preact, preact-render-to-string and valibot have no dependencies of their own
  ([preact](https://registry.npmjs.org/preact/latest),
  [preact-render-to-string](https://registry.npmjs.org/preact-render-to-string/latest)). Vite was
  already in the tree as Vitest's peer.
- The renderer escapes text and attribute values and drops `on...` attributes
  ([source](https://github.com/preactjs/preact-render-to-string/blob/main/src/index.js)). What it
  leaves open (`dangerouslySetInnerHTML`, `style` objects, URL schemes) is closed by lint bans
  (ADR-0006) and the href rules in the models (ADR-0003).
- Node runs `.ts` by stripping types and doesn't run `.tsx`
  ([Node docs](https://nodejs.org/api/typescript.html)).
- Package counts at the time, roughly: Astro about 210, Eleventy about 110, SvelteKit about 55,
  against about 25 on this build path. That gap matters less than it looks, because the test and
  lint tools already put several hundred packages in the lockfile. The real gain is that the code
  turning content into pages stays small enough to read.

## Consequences

- I own what a framework would hand me. In M1 that's routing over the content folders, Markdown
  rendering for case studies, the image pipeline, video posters, the resume PDF, the sitemap and
  robots files, and a dev loop.
- There's no dev server with hot reload yet: `pnpm build`, then `pnpm serve`. The first M1 task
  adds `pnpm dev` (tsc and Vite in watch mode, rebuild and serve, reload by hand).
- Vite does one small job, so swapping it for Rolldown or plain tsc output stays cheap.
- I look at Astro again if the generator code (`src/controllers/site`, `src/platform` and
  `src/main.ts`, tests left out) passes 1500 lines, or if one M1 feature takes more than a day of
  generator work. That route would be Astro 7 with its built-in CSP, stylesheets never inlined and
  the inline limit at zero.
