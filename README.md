# karimelkashef8236.github.io

The source of my portfolio site, https://karimelkashef8236.github.io/

Right now it's a skeleton: the build, the checks and the deploy pipeline are in place, and the
projects, demos and my resume come next.

## How it works

Everything the site says sits in JSON files under `content/`. At build time TypeScript validates
that content, renders each page to static HTML with Preact, and writes the result to `dist/`. The
browser gets that HTML, one stylesheet and one small script, all from the same origin and under a
strict Content Security Policy. Nothing runs on a server, nothing tracks you, and nothing loads
from anyone else's site.

## Running it

You need Node at the exact version in `.node-version` and pnpm 11.29.0. Other pnpm versions are
refused, and the tests fail on any other Node.

    pnpm install
    pnpm build
    pnpm serve

The site is then at http://127.0.0.1:4173/

## Checks

- `pnpm check:fast` runs the type check, lint (layer rules included), formatting, unit tests, the
  build and the checks on the built files. I run it before every commit.
- `pnpm check` adds HTML validation, the link check, a leak check over the files and the history,
  end-to-end tests in Chromium, Firefox and WebKit, accessibility tests in Chromium, Lighthouse
  budgets, a secret scan and `pnpm audit`. I run it before I push.

The secret scan runs in a container, so it needs Docker. Without Docker it's skipped locally with a
notice; CI always runs it. CI runs the same checks on every push to `main` or a milestone branch
and on every pull request to `main`, and only `main` deploys.

## Where things are

- `content/`: what the site says
- `src/models/`: content types and validation
- `src/views/`: the components that render the markup, and the styles
- `src/controllers/site/`: routes, page assembly and the CSP, at build time
- `src/controllers/client/`: the small script the browser runs
- `src/platform/`: file system work for the build
- `tooling/`: build checks, the local server, Lighthouse, and the leak and secret scans
- `tests/`: unit, tooling and end-to-end tests
- `docs/`: [decisions](docs/adr/), [dependency reviews](docs/deps.md),
  [content rules](docs/content.md) and [security notes](docs/security/threat-model.md)

## License and security

The code is public so you can read it. There's no license file, so it isn't licensed for reuse.

Found a security problem? See [SECURITY.md](SECURITY.md).
