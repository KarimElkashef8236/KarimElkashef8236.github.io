# Security

This repo builds a static site. There's no server code, no accounts, no forms, no cookies and no
third-party requests. Even so, I want to hear about anything that could hurt a visitor or let
someone change what the site says.

## Reporting a problem

Please report it privately through GitHub: the "Report a vulnerability" button on this repo's
Security tab. Please don't open a public issue for it.

Tell me what you found, how to reproduce it and what you think it allows. I'll reply as soon as I
can, fix what's confirmed, and credit you in the fix if you'd like that.

## In scope

- The live site at https://karimelkashef8236.github.io/: script injection, a way around the
  Content Security Policy or Trusted Types, or anything on the site that exposes something private
  (file paths, email addresses, metadata in images or video).
- This repo: the build and its checks, the CI workflow, the deploy path, and anything committed
  that shouldn't be.
- A dependency, when the way this repo uses it makes the site or the build exploitable.

## Out of scope

- Headers GitHub Pages doesn't let a site set, such as `X-Frame-Options` or a `frame-ancestors`
  policy. They're accepted and written down in
  [ADR-0008](docs/adr/0008-browser-security-baseline.md).
- Problems in GitHub Pages or GitHub Actions themselves. Please report those to GitHub.
- Anything that needs an already compromised device or browser.
- Scanner output without a way to exploit it.

How the site is defended, and what's accepted as a risk, is in
[the threat model](docs/security/threat-model.md).
