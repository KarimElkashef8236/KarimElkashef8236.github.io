# ADR-0006: Lint, format and security bans

Status: accepted (2026-11-30)

## Context

Views render to strings at build time with preact-render-to-string. It escapes text and attribute
values and drops attributes that start with `on`, but it passes `dangerouslySetInnerHTML` through
as raw HTML, turns a `style` object into a `style` attribute and doesn't check URL schemes
([source](https://github.com/preactjs/preact-render-to-string/blob/main/src/index.js)). In the
browser, `innerHTML` and its relatives turn any string into markup. The Content Security Policy
and Trusted Types (ADR-0008) stop most of this at runtime, but not every browser enforces Trusted
Types, and a lint error on my machine is cheaper than a violation on the live site.

## Decision

ESLint with its core rules and typescript-eslint only, no security plugin, `--max-warnings 0`.

Everywhere in `src`:

- Member access to HTML string sinks is banned however it's written (`a.b`, `a['b']` or
  ``a[`b`]``): `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `createContextualFragment`,
  `setHTMLUnsafe`, `parseHTMLUnsafe`, `parseFromString`, `srcdoc` and `writeln`.
- `document.write` and `ownerDocument.write` are banned, and so is `dangerouslySetInnerHTML` as a
  JSX attribute, an object key or a string.
- `no-eval`, `no-new-func`, `@typescript-eslint/no-implied-eval` and `no-script-url`.
- `no-console`, except `warn` and `error`.
- Type imports are separate statements (`consistent-type-imports`), which is what lets
  dependency-cruiser see that views and platform only import model types (ADR-0003).
- Every `switch` over a union is exhaustive.
- typescript-eslint's `strictTypeChecked` set. Tests, tooling and config files get
  `recommendedTypeChecked`.

In views: no `style` attribute, no attribute starting with `on` and a capital letter, no
`<style>` element, and `<script>` only in `src/views/document.tsx`.

In client controllers: every `addEventListener` call passes a third argument, the `{ signal }` the
controller was mounted with, so listeners go away with their controller.

In the pure layers (models, views, site controllers): no browser or Node global that isn't part of
the language (the list is built from the pinned `globals` package, so it covers the whole DOM, not
a handful of names), nothing reached through `globalThis`, and no Node or out-of-layer imports
(ADR-0003).

Prettier formats everything except Markdown: single quotes, 110 columns, trailing commas, LF line
endings.

## Evidence

- `tests/tooling/lint-rules.test.ts` lints one probe file per layer under
  `tooling/lint-fixtures/lint/`. Every line marked `// lint:` must raise exactly the rules it lists
  and no other line may raise anything. The probes sit under the same config blocks as the real
  layers.
- Turning one ban off makes that test fail (checked by hand when the config was written).

## Consequences

- In a flat config, a later block that sets `no-restricted-syntax` replaces the earlier list
  instead of adding to it, so every layer block repeats the security list. The probes prove each
  block still carries it.
- Every ban message names its ADR, so the error explains itself.
- A new sink or banned pattern means one more selector and one more probe line.
