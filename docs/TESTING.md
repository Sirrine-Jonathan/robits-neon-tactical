# Testing, lint, format, and coverage

All checks run locally. There is no GitHub Actions CI (the only
workflow was removed 2026-12-26; Actions runs were billing-blocked),
so nothing runs these for you on a PR: run them before opening one
and report the exact counts in the PR description.

## Commands

| Command                       | What it does                                                                   |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `npm run test:unit`           | Vitest unit suite (`src/**/*.test.ts(x)`, jsdom).                              |
| `npm run test:coverage`       | Unit suite with v8 coverage; fails below the thresholds in `vitest.config.ts`. |
| `npm run test:e2e:regression` | Playwright MSW regression suite (mocked backend, a11y specs included).         |
| `npm run test:e2e`            | Full-stack Playwright suite against a local `netlify dev`.                     |
| `npm run lint`                | ESLint (flat config, `eslint.config.mjs`) over the whole repo.                 |
| `npm run lint:fix`            | ESLint with autofix.                                                           |
| `npm run format`              | Prettier-write the files you have changed (see gradual adoption below).        |
| `npm run format:check`        | Prettier-check changed files; `npm run format:check -- dev` checks vs `dev`.   |
| `npm run build`               | Production Vite build.                                                         |
| `npm run check`               | Lint + build + functions build + unit + full-stack E2E.                        |

E2E is MSW-only for regression work: never run E2E against
production (robits.fun) and never point tests at the production
database. The full-stack suite runs against a local `netlify dev`.

## Coverage

`npm run test:coverage` writes text, JSON, and HTML reports to
`coverage/` (gitignored; open `coverage/index.html` to browse).
Coverage includes `src/**/*.ts(x)` excluding tests and `src/mocks/`.

Thresholds in `vitest.config.ts` are set at or just below the
measured baseline (2026-12-26, see below) so the command passes
today and only fails if coverage regresses. They are a floor, not
a target: raise them in the same PR that raises coverage, and
never lower them to make a failing run pass without saying so in
the PR.

Measured baseline (2026-12-26, dev `7fb927b` plus this tooling):
lines 58.65% (4139/7057), statements 57% (4724/8287), functions 53.36% (976/1829), branches 52.34% (3973/7590). Thresholds are set roughly 3 points below each (55/54/50/49) to tolerate run-to-run variance from the known failures and timeouts below.

## Lint

ESLint uses the flat config in `eslint.config.mjs`:
`@eslint/js` + `typescript-eslint` recommended, React Hooks, and
React Refresh. Rules that catch real bugs are errors
(`react-hooks/rules-of-hooks`); rules the existing codebase does
not yet satisfy (`no-explicit-any`, unused vars, exhaustive-deps,
...) are warnings, so `npm run lint` exits 0 today and the warning
count is the burn-down list. Baseline at adoption: 0 errors, 841 warnings (618 `no-explicit-any`, 144 unused vars, 24 `no-empty`, 18 exhaustive-deps, 14 react-refresh, the rest single digits). The React Compiler
rules from `eslint-plugin-react-hooks` v7 are off (the codebase
does not use the React Compiler); revisit if it is adopted.

## Format: gradual adoption

Prettier config (`.prettierrc.json`) matches the dominant existing
style: double quotes, semicolons, 2-space indent, 100-column print
width, trailing commas. The repo was **not** reformatted in one
commit. Instead:

- The pre-commit hook formats staged files, so a file becomes
  Prettier-formatted the next time anyone touches it.
- `npm run format` / `format:check` operate on changed files only
  (`scripts/format-changed.mjs`), never the whole repo. Pass a base
  ref to check a whole branch: `npm run format:check -- dev`.
- To format one file on demand: `npx prettier --write <path>`.

Expect a formatting-only hunk the first time you touch a legacy
file; that is the adoption mechanism working, not scope creep.
If a repo-wide format commit is ever wanted, do it as its own
standalone PR so it does not bury a behavior change.

## Pre-commit hook

Husky + lint-staged, installed by the `prepare` script on
`npm install` (skipped in CI, without git, or with `HUSKY=0`).
On commit, for staged files only:

1. `eslint --fix` and `prettier --write` on code files,
   `prettier --write` on JSON/Markdown/CSS/HTML/YAML.
2. `vitest related --run` for staged `src/` files: the unit tests
   that import what you changed (a staged test file runs itself).

Bypass when you must: `git commit --no-verify` (or
`HUSKY=0 git commit ...`). If you bypass because a pre-existing
failure blocked you, say so in the PR. Setup on a fresh clone is
just `npm install`; verify with `git config core.hooksPath`
(should print `.husky/_`).

## Known pre-existing unit failures

As of 2026-12-26 the unit suite has roughly 10 pre-existing stale
failures on `dev`, unrelated to any single change: Hazards
snapshots (x4), TutorialOverlay (x3), BattleStatus, and timeouts.
Measured 2026-12-26 with coverage on, before the timeout change: 658 passed / 11 failed (669 tests, 88 files): the 8 stale failures above plus 3 `boardGenerator` property tests timing out at the old 5s default under parallel coverage load. The global `testTimeout` is now 15s in `vitest.config.ts` for those heavy property tests; the final verification run after that change was 664 passed / 5 failed (Hazards x4, BattleStatus x1; TutorialOverlay passed that run, so treat it as flaky), coverage lines 58.83%, and no threshold failure. The remaining stale assertion failures stay until their areas are next touched. If your change touches one of those areas,
fix the stale test in the same PR when the correct behavior is
clear; otherwise note the pre-existing failure in the PR with the
exact counts (passed/failed) so reviewers can tell yours from
the baseline.
