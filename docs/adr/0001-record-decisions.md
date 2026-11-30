# ADR-0001: Record decisions as ADRs

Status: accepted (2026-11-30)

## Context

This site is small, but it makes a lot of choices that aren't obvious from the code: why there's
no framework, why the CSP looks the way it does, why a check exists at all. Six months from now I
won't remember the reasons, and anyone reading the repo never knew them.

## Decision

Every decision that shapes the code gets a short record in `docs/adr/`, numbered in order. Each
one has a status (proposed, accepted, superseded), the context, the decision, the evidence behind
it and what it costs. Evidence is a public link or a test in this repo that proves the decision
holds.

A record isn't rewritten when the decision changes. A new record supersedes it and says so, and
the old one gets its status changed to point at the new one.

## Evidence

- `tests/tooling/docs.test.ts` checks that every record has a number, a title and a status, and
  that every record a config file or lint message cites actually exists.

## Consequences

- Lint messages and config comments can point at a record instead of explaining themselves inline.
- Writing the record is part of the change, not a follow-up.
