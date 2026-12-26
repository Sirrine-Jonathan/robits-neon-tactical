# Dev process queue (post-release)

Captured 2026-12-26 at Jonathan's direction, after the release
queue for `dev`. Nothing here blocks a release; each item is a
small, separately reviewable change for after the Dec 26 release.
Current state is noted so the next agent does not re-derive it.

## Changelog seen-state: evaluate localStorage/cookies vs DB

- Current: `users.last_seen_changelog_version` in Neon, modal on
  production only, dev/preview via `?changelogPreview=1`
  (see `CHANGELOG.md` and `src/changelog.ts`). Accounts and the DB
  are shared across dev/prod, which is why dev dismissals must
  never mark seen.
- Evaluate: localStorage/cookie seen-state (per device, no DB
  write, works signed-out) vs current DB state (per account,
  follows the player across devices, needs the production gate).
  Decide explicitly; if local, keep a version key and a migration
  story for accounts that already dismissed in the DB.

## GitHub release tagging

- Current: releases are `dev` -> `main` PRs; no git tags or GitHub
  Releases. Changelog versions (v1, v2, ...) are the only version
  numbers players see.
- Add: tag each `main` release (e.g. `v4` matching the changelog
  version) with short release notes linking the changelog entry.
  Decide who tags (Jonathan or Mica after his release call) and
  whether tagging is manual or scripted. No GitHub Actions
  (removed 2026-12-26, billing-blocked), so do not design this
  around a workflow.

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

## API / webhooks / WebMCP docs kept current

- Current surfaces: Netlify functions API, Stripe webhook
  (entitlement source of truth, see `docs/ACCOUNT_UNLOCK.md`),
  WebMCP tools (`src/services/webmcp.ts`), and `public/llms.txt`
  for agents. Docs have drifted before (disabled Warp cards were
  still described in `llms.txt` until 2026-12-26).
- Add a docs-current check to the PR template/checklist: any PR
  changing commands, cards, hazards, endpoints, webhook behavior,
  or WebMCP tools updates `llms.txt`, the Developers page, and the
  relevant `docs/` file in the same PR. Consider a unit test that
  asserts enabled card types and constant moves match `llms.txt`.

## CONTRIBUTING: branch / PR / commit conventions

- Current: conventions live in `AGENTS.md` (branch off `dev`, PRs
  to `dev`, batched `dev` -> `main` releases on Jonathan's call,
  never push `main`, local tests with exact counts in the PR).
- Add a human-facing `CONTRIBUTING.md` that mirrors `AGENTS.md`
  without duplicating it into drift: link to `AGENTS.md` for the
  agent workflow and state the branch/PR/commit-message
  conventions once (conventional-commit prefixes are already the
  de facto style: `feat:`, `fix:`, `chore:`, `docs:`).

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

- Current: desktop gets the fullscreen grid, floating registers,
  circle buttons, and lower-sheet panels (Dec 24-25 layout).
- Queue a desktop pass: use the extra width deliberately (board
  size vs panels, keyboard shortcuts, hover states) without
  regressing the mobile layout or the whole-board fit tests.
  Verify with the desktop geometry specs in the regression suite.
