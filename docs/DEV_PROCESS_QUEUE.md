# Dev process queue (post-release)

Captured 2026-12-26 at Jonathan's direction, after the release
queue for `dev`. Nothing here blocks a release; each item is a
small, separately reviewable change for after the Dec 26 release.
Current state is noted so the next agent does not re-derive it.

`docs/DEV_PROCESS.md` is now the process source of truth
(`CONTRIBUTING.md` for humans, `AGENTS.md` for agents). Items
below marked Done landed with that document; the rest remain
open.

## Changelog seen-state: evaluate localStorage/cookies vs DB - Done

- Current: `users.last_seen_changelog_version` in Neon, modal on
  production only, dev/preview via `?changelogPreview=1`
  (see `CHANGELOG.md` and `src/changelog.ts`). Accounts and the DB
  are shared across dev/prod, which is why dev dismissals must
  never mark seen.
- Done: decided and implemented. Signed-in keeps the DB value
  (per account, follows the player); signed-out visitors on
  production get the same once-per-version modal with the seen
  version in localStorage (`robits_last_seen_changelog_version`),
  queued out of game/auth/unlock/challenge paths, preview never
  records. Cookie rejected (value never needs the server);
  rationale and trade-offs in `docs/DEV_PROCESS.md`. No migration
  needed: the two stores are deliberately not synced.

## GitHub release tagging - Done (convention)

- Current: releases are `dev` -> `main` PRs; no git tags or GitHub
  Releases. Changelog versions (v1, v2, ...) are the only version
  numbers players see.
- Done: convention documented in `docs/DEV_PROCESS.md` -
  annotated `v<changelog-version>` tag (or
  `release-YYYY-MM-DD` with no changelog bump) on the `main`
  release merge commit, created manually at release time by
  whoever Jonathan has merge the release, after his explicit
  release call. No GitHub Actions. First tag is created at the
  next release sitting; tags are never moved or reused.

## Test coverage targets

- Current: Vitest unit suite plus the MSW Playwright regression
  suite (`playwright.regression.config.ts`), both run locally;
  no coverage threshold is enforced (`@vitest/coverage-v8` is
  installed, coverage config exists in `vitest.config.ts`).
- Set explicit targets (e.g. lines/branches for `src/game/` and
  `netlify/functions/` separately), measure the current baseline
  first, and only then consider a local check that fails below
  target. Keep E2E MSW-only; never against production.

## Lint / format / pre-commit hooks

- Current: no ESLint/Prettier config and no pre-commit hooks in
  the repo; style is by convention and review.
- Add incrementally: formatter first (one repo-wide format commit,
  then format-on-save), then lint rules that match existing code,
  then a lightweight pre-commit hook (format + unit tests for
  touched areas). Avoid a hook so slow that agents bypass it.

## API / webhooks / WebMCP docs kept current - Done (checklist)

- Current surfaces: Netlify functions API, Stripe webhook
  (entitlement source of truth, see `docs/ACCOUNT_UNLOCK.md`),
  WebMCP tools (`src/services/webmcp.ts`), and `public/llms.txt`
  for agents. Docs have drifted before (disabled Warp cards were
  still described in `llms.txt` until 2026-12-26).
- Done: the docs-currency requirement (llms.txt, Developers
  page, `docs/`, WebMCP, changelog, same PR) is in
  `docs/DEV_PROCESS.md` and in the PR description checklist
  there. Still open as a smaller follow-up: a unit test that
  asserts enabled card types and constant moves match
  `llms.txt`.

## CONTRIBUTING: branch / PR / commit conventions - Done

- Current: conventions live in `AGENTS.md` (branch off `dev`, PRs
  to `dev`, batched `dev` -> `main` releases on Jonathan's call,
  never push `main`, local tests with exact counts in the PR).
- Done: `CONTRIBUTING.md` (human summary) and `AGENTS.md`
  (agent summary) both point at `docs/DEV_PROCESS.md`, where
  branch/PR/commit conventions are stated once.

## Feature branches optional for small work?

- Current: `AGENTS.md` requires a feature branch off `dev` for
  everything; Mica/Douglas may merge feature PRs into `dev`.
- Decide and document: whether tiny docs/copy fixes may go
  straight to `dev` (still never `main`), and if so what counts
  as small (docs-only? one file? no behavior change?) and what
  verification still applies. Until decided, keep branching.

## 3D exploration (gradual, manual)

- Current: 2D board only. Explore 3D gradually and manually
  (prototype behind a flag or on a throwaway branch), judging
  readability, performance on phones, and blind/keyboard
  playability before any commitment. No release depends on it.

## Desktop improvement

- Current: at >=1100px the desktop Tabbed Rail (flush square
  board, right rail with registers, pill tabs, pinned lock);
  below that the Dec 24-25 mobile layout. Implemented on
  `feature/desktop-improvement` (Figma B, picked 2026-12-30),
  awaiting Jonathan's manual pass before merge to `dev`; see
  `docs/DESKTOP_IMPROVEMENT_PLAN.md`.
- Follow-ups after his pass: keyboard shortcuts beyond tab arrows,
  hover states, ultrawide rail use. Verify with the desktop
  geometry specs in the regression suite.
