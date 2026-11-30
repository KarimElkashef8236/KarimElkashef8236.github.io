# ADR-0009: CI and the Pages deploy

Status: accepted (2026-11-30)

## Context

The site deploys to GitHub Pages from GitHub Actions. Whatever reaches `main` goes live, so the
workflow is part of the attack surface: an action that changes under a tag, a token with more
rights than it needs, or a deploy that skips a check would all put something on the site I didn't
review. This repo is public too, so its logs, artifacts and every pushed commit are public, and a
pushed commit can't really be taken back.

## Decision

One workflow, `.github/workflows/ci.yml`.

- Triggers: a push to `main` or a milestone branch (`m<number>-<name>`), a pull request to `main`,
  and a manual run. Never `pull_request_target` or `workflow_run`.
- `permissions: {}` at the top. Each check job gets `contents: read` and nothing else. Only the
  deploy job gets `pages: write` and `id-token: write`.
- Five jobs:
  - `build` runs the type check, lint, formatting, unit tests, the build, the build checks, HTML
    validation, the link check, the leak check over files and `pnpm audit`, then publishes a digest
    of the built site. On `main` it also packs the site as the Pages artifact.
  - `e2e`, `lighthouse` and `secrets` each build again, must match that digest, and then run the
    browser tests, the Lighthouse budgets, and the secret scan plus the leak check over history.
  - `deploy` runs only on `main`, for a push or a manual run, after all four checks pass on that
    exact commit. It deploys the artifact the build job verified, in the `github-pages`
    environment, which only accepts `main`.
- `build`, `e2e` and `lighthouse` run inside the official Playwright image, pinned by digest, as a
  non-root user. `secrets` runs on the bare runner because it starts its own container.
- Every action is pinned to a full commit SHA and every image to a digest, each with a review in
  [deps.md](../deps.md). Every install is `pnpm install --frozen-lockfile --ignore-scripts` with no
  cache. Checkouts don't keep credentials. No job uses a secret, and no `run:` block contains a
  `${{ }}` expression.
- Artifacts: the Playwright report on every run and the Lighthouse reports only when a budget
  fails, each kept 7 days, and the Pages artifact kept 1 day. Nothing else is uploaded, and logs
  never print environment variables or tokens.
- Concurrency: one run per branch, an older run on the same branch is cancelled except on `main`,
  and deploys never cancel each other.

How `main` moves:

- I push a milestone branch only after a local pre-push privacy check passes, and CI runs on it.
- When CI is green and I've reviewed the result, `main` is fast-forwarded to that exact commit and
  pushed. Nothing is merged through GitHub's merge buttons, because a GitHub merge writes its own
  committer onto every commit, and every commit here keeps my own noreply identity as both author
  and committer. A pull request can still serve as a review page; it's closed by the fast-forward.
- The repo settings this relies on, turned on when the site moves to this workflow: a ruleset on
  `main` with the four check jobs required, no force push, no deletion, linear history and no
  bypass; Actions limited to pinned SHAs; approval before any workflow runs for an outside
  contributor's pull request; private vulnerability reporting; Dependabot alerts and security
  updates. A Dependabot pull request is a signal, never merged as is: the same bump lands as my own
  commit with its review, and the bot's pull request is closed.

Going live, in this order:

1. The old holding page is kept on its own branch, so it can be served again.
2. The repo settings listed above are turned on, and each one is confirmed in the settings
   afterwards, private vulnerability reporting included, since SECURITY.md points to it.
3. In the repo settings, the Pages source switches from the branch publisher to GitHub Actions. I
   check the live site right after the switch.
4. Only then does `main` move: it's fast-forwarded to the reviewed commit and pushed. That push
   runs CI, and the deploy job publishes the site once every check passes.
5. I check the live site again after that first deploy.

Rolling back:

- To serve the holding page again, its branch is added to the `github-pages` environment's allowed
  branches and the Pages source points at it; both are undone once `main` is fixed.
- Once Actions deploys work, the normal rollback is a revert on `main`, which goes through every
  check and redeploys. Re-running an old deploy isn't a rollback, since its artifact only lives a
  day.

## Evidence

- `tests/tooling/workflow-policy.test.ts`: triggers, exact permissions per job, the deploy job's
  condition, needs and environment, SHA and digest pins, install flags, no caches, no secrets, no
  expressions in `run:` blocks, artifact paths and retention, container options, and no
  `E2E_SKIP` in CI.
- `tests/tooling/deps-doc.test.ts`: every action SHA and image digest in the workflow has a review.
- `tests/tooling/dist-digest.test.ts` and the digest steps in the workflow.
- GitHub's docs on
  [custom Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages),
  [publishing sources](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site),
  [rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)
  and [push protection](https://docs.github.com/en/code-security/secret-scanning/introduction/about-push-protection).

## Consequences

- Every deploy waits for the whole check suite, a few minutes per push.
- The checks a ruleset requires are the job names, so renaming a job means updating the ruleset in
  the same change.
- Any new action or image needs a review and a pin before the workflow can use it, and the policy
  test catches one that slips in without.
- There's no "pull request required" rule on `main`, since that would force a GitHub-written merge
  commit. The required checks and the linear history rule do the gatekeeping instead.
