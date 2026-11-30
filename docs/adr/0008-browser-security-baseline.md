# ADR-0008: Browser security baseline

Status: accepted (2026-11-30)

## Context

The site is static HTML on GitHub Pages, and Pages doesn't let a site set response headers. So
the Content Security Policy has to be a `<meta>` tag, and some protections that only exist as
headers aren't available at all. The site has no forms, no accounts, no analytics and nothing that
changes state, and it should stay that way unless a decision says otherwise.

## Decision

Every page carries this policy in a `<meta http-equiv="Content-Security-Policy">` tag, right after
`<meta charset>`:

```
default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self';
media-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none';
require-trusted-types-for 'script'; trusted-types 'none'
```

(one line in the page, wrapped here). It's built from a frozen object in
`src/controllers/site/csp.ts`.

- `default-src 'none'` with `'self'` per resource type, so anything not listed (`connect-src`,
  `frame-src`, `worker-src` and the rest) is blocked outright.
- No `'unsafe-inline'`, `'unsafe-eval'`, hashes, nonces, `data:`, `blob:` or other hosts. The build
  never inlines anything, so the policy doesn't need them.
- Trusted Types are required and no policy may be created. In browsers that support them,
  assigning a string to any DOM HTML sink throws. The site's own code never needs one; the lint
  bans (ADR-0006) cover browsers without support.
- No `upgrade-insecure-requests`: every subresource is same-origin and relative, hrefs reject
  `http:`, Pages already redirects HTTP to HTTPS, and the directive can upgrade loopback requests
  during local tests.
- `<meta name="referrer" content="no-referrer">` on every page. There are no analytics that want a
  referrer back, and a visitor following a link out leaks nothing about where they came from.
- Links that leave the site carry `rel="noopener noreferrer"`. No link opens a new tab.
- The script and every stylesheet are external files with Subresource Integrity hashes.
- Clickjacking is accepted and written down. Pages can't send `X-Frame-Options` or a
  `frame-ancestors` header, and `frame-ancestors` is ignored in a meta tag. Nothing on the site is
  clickable in a way that changes anything, and frame-busting scripts are unreliable. This gets
  revisited if the site ever gains something interactive that matters.

Limits of a meta policy, accepted: `frame-ancestors`, `report-uri`, `report-to` and `sandbox` are
ignored in a meta tag; the policy only covers what comes after the tag, which is why it sits
second in `<head>`; it doesn't cover non-HTML files opened directly; and there's no violation
reporting, so the end-to-end tests are the detector (they fail on any violation).

Headers the live site sent on 2026-11-30, recorded so changes are noticed: a 200 with
`Strict-Transport-Security: max-age=31556952`, `Access-Control-Allow-Origin: *` and
`Cache-Control: max-age=600`; plain HTTP answers with a 301 to HTTPS; unknown paths return 404. No
CSP, `X-Frame-Options`, `Referrer-Policy`, `X-Content-Type-Options`, `Permissions-Policy` or
`Cross-Origin-Opener-Policy` header. HSTS on github.io isn't documented, so nothing relies on it.

## Evidence

- `src/controllers/site/csp.test.ts`: the exact policy string, and no inline, eval, wildcard,
  `data:`, `blob:` or `http:` source.
- `src/views/document.test.tsx`: charset first, then the CSP, then the referrer policy; one module
  script with SRI; stylesheets with SRI.
- `src/controllers/site/assemble.test.ts`: every page passes html-validate with
  `require-csp-nonce`, `no-inline-style` and `require-sri` as errors.
- [CSP Level 3](https://www.w3.org/TR/CSP3/) on what a meta policy ignores;
  [MDN on X-Frame-Options](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Frame-Options)
  (no effect in a meta tag).

## Consequences

- Any future need for inline code, a third-party host or a framed embed is a visible change to
  this policy and to its test, not something that slips in.
- Trusted Types only protect browsers that enforce them from a meta tag. The e2e suite tries a
  string HTML sink in each engine and skips only where an engine has no Trusted Types at all.
  Chromium, Firefox and WebKit all enforce it from the meta tag: in the first full CI run
  (2026-11-30, Playwright 1.64.1's browser builds) the test ran and passed in all three, with none
  skipped. An older browser without Trusted Types still has the CSP and the lint bans (ADR-0006).
- If the site ever moves to a host that can send headers, the same policy moves to a header and
  gains `frame-ancestors 'none'` and reporting.
