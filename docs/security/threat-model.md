# Threat model

What's worth protecting on this site, who might go after it, and what stands in the way. Each
defense names the check or test that shows it holds. When a milestone changes the picture, it gets
its own dated section instead of a rewrite of this one.

## What's worth protecting

- A1 What the site says about me: its words, pictures and demos, and that only I change them.
- A2 Details of private projects: only what I've approved may appear. No source, internal docs,
  local paths, secrets or links to private repos.
- A3 Visitors: their safety (no injected script, nothing harmful served) and their privacy (no
  tracking, nothing leaked through the referrer).
- A4 Other people who show up in screenshots or recordings: their names, email addresses and ID
  numbers.
- A5 The deploy path: my GitHub account, this repo, its Actions and the Pages environment.
- A6 The address itself, which is tied to my GitHub user name.

## Threats and defenses (M0, 2026-11-30)

"From the cutover" marks repo settings that get turned on when the site moves to the GitHub
Actions deploy (ADR-0009). Until then they aren't in place.

- T1 A compromised npm package, direct or deep in the tree, running at install, build or test
  time.
  - No install scripts run, a version must be a week old, a drop in publish trust is refused,
    versions are exact, CI installs only what the lockfile says, and every direct package has a
    written review (`tests/tooling/pnpm-policy.test.ts`, `tests/tooling/deps-doc.test.ts`).
  - Anything it slips into the built site trips the build checks (inline code, unknown files, a
    wrong integrity hash: `tests/tooling/verify-build.test.ts`) or the CSP in the browser
    (`tests/e2e/security.spec.ts`).
- T2 A compromised or re-tagged GitHub Action or container image.
  - Actions are pinned to commit SHAs and images to digests, each with a review; every job has the
    least permissions it needs; only the deploy job can publish, and it runs one official action
    (`tests/tooling/workflow-policy.test.ts`, `tests/tooling/deps-doc.test.ts`).
- T3 A malicious pull request from a fork.
  - Only the `pull_request` trigger with a read-only token, no secrets exist to steal, deploys
    happen only from `main`, and `main` only moves to a commit I've reviewed
    (`tests/tooling/workflow-policy.test.ts`, ADR-0009). From the cutover, an outside
    contributor's workflow also needs approval before it runs.
- T4 Content that carries an attack: pasted markup, script URLs, bidi tricks, hidden characters,
  or private details in an image or video.
  - Strict schemas, escaping in the views, the href rules and the banned characters
    (`src/models/text.test.ts`, `src/models/link.test.ts`, `src/models/site.test.ts`, the view
    tests); privacy patterns over the built output (`tests/tooling/verify-build.test.ts`); and from
    M1, metadata stripping plus a privacy pass on every image and video (ADR-0010).
- T5 Someone takes over my GitHub account and pushes or deploys.
  - Maintainer account hardening, GitHub's secret scanning with push protection, and an account
    review in the M3 pen test. From the cutover, a ruleset on `main` with no bypass as well. A
    stolen sign-in still gets far; this one rests mostly on GitHub's account security.
- T6 Someone claims the name or a domain.
  - The account isn't renamed while the site lives at this address. If a custom domain comes
    later, it's verified in GitHub first, and its DNS record goes before Pages does.
- T7 A curious visitor reading the page source, file metadata or the git history.
  - No source maps, privacy checks on the built output, one noreply identity as author and
    committer on every commit, and working files never committed (`tests/tooling/leak-check.test.ts`,
    `tests/tooling/leak-scan.test.ts`, `tests/tooling/verify-build.test.ts`).
- T8 A dev dependency running on my machine during a build or test. It runs as me, so it could read
  other files and credentials there, push through the GitHub API or change repo settings, and no
  local hook sees an API call.
  - Once a dependency runs as the maintainer, it has the maintainer's GitHub access, and neither
    the ruleset nor account hardening stops that. The defenses are the ones that keep it from
    running at all: the small reviewed tree and the release age gate. Containers get only what
    they need: the secret scan sees a mirror clone of the history and the built site, read-only,
    with no network (`tests/tooling/secrets.test.ts`).
- T9 Public text outside git: pull request titles and bodies, comments, issues, workflow run
  names, logs and artifacts, Dependabot pull requests, the repo's About, topics and social preview.
  - That text is written in a file first and goes through the same local privacy check as a
    commit. CI never prints environment variables, tokens or local paths, and uploads only the
    test reports and, on `main`, the Pages artifact (`tests/tooling/workflow-policy.test.ts`).
- T10 A pushed commit is effectively permanent: it stays fetchable after its branch is deleted or
  force-pushed, and cleaning it up takes GitHub Support plus rotating anything it exposed.
  - So every check runs before a push, never after: the commit hooks, a local pre-push privacy
    check, and CI before anything reaches `main`.
- T11 Commit data GitHub writes itself. A merge button, "Update branch" or an edit in the web UI
  records the account's web identity as committer.
  - `main` only moves by fast-forward to a commit made locally, nobody uses those buttons, and the
    leak check fails on any second author or committer identity
    (`tests/tooling/leak-check.test.ts`, ADR-0009).

## Risks accepted for M0

- No `frame-ancestors` or `X-Frame-Options`, so the site can be framed. Nothing on it changes
  state (ADR-0008).
- No CSP violation reports; the end-to-end tests are the only detector.
- The response headers GitHub Pages sends are outside my control.
- Trusted Types only help in browsers that enforce them from a meta tag; the lint bans cover my
  own code everywhere (ADR-0006).
- The build trusts the native binaries in Vite's bundler and Playwright's browsers.
- GitHub is the single point of control for the account, the repo, Actions and Pages.
- Dev dependencies run with my rights during tests (T8). Reviews and the age gate lower the odds,
  they don't remove it.
