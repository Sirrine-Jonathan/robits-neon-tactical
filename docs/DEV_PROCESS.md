# Robits development process

The single source of truth for how work moves from an idea to
production. `AGENTS.md` is the agent-facing summary of this
document and `CONTRIBUTING.md` is the human-facing summary; if
they ever disagree with this file, this file wins and the
summary should be fixed in the same PR that notices.

This repository is public. Never commit secrets, tokens,
passwords, or connection strings to code, docs, tests, or
commit history. Secrets live in Netlify/Neon environment
variables only.

## Branches

- `main` is production (robits.fun, deployed by Netlify).
  Never push to `main` directly, and never open a feature PR
  against `main`.
- `dev` is the integration branch. All feature work branches
  off up-to-date `dev` and PRs back into `dev`. Merging to
  `dev` does not deploy production.
- Branch names use a type prefix and a short kebab-case slug:
  - `feature/<slug>` - new player-facing behavior
  - `fix/<slug>` - bug fixes
  - `chore/<slug>` - tooling, cleanup, dependency, test work
  - `docs/<slug>` - documentation-only changes
  - `release/<slug>` - release preparation only (see Releases;
    the normal release is a `dev` -> `main` PR and needs no
    branch)
- Every change gets a branch and a PR, including small
  docs/copy fixes. There is no direct-to-`dev` shortcut until
  Jonathan decides otherwise; the PR is the review and test
  record. (Open question tracked in
  `docs/DEV_PROCESS_QUEUE.md`.)
- After a PR merges, delete the local and remote feature
  branch. After a release, sync `dev` with `main` (merge
  `main` back into `dev`) if they have drifted.

## Workflow

1. Sync: check `git status` is clean, check out `dev`, pull.
2. Branch off `dev` with the naming above.
3. Implement, with tests (see Testing). Reproduce a bug with a
   failing test before fixing it.
4. Verify on the exact surface players will use (see Manual
   testing), not just in unit tests.
5. Open a PR into `dev`. Mica/Douglas may merge feature PRs
   into `dev` after review; Jonathan's manual pass gates the
   release, not every `dev` merge.
6. Production ships in batched releases: one `dev` -> `main`
   PR containing everything ready since the last release,
   merged only on Jonathan's explicit call. The only other
   PRs into `main` are true hotfixes with Jonathan's explicit
   approval.

### Netlify credits: batch production deploys

Netlify is on the Free plan: 300 credits/month, hard limit
(the site pauses when credits run out), and each successful
production deploy costs 15 credits. Deploy Previews are free.
That budget is why `dev` exists: merge freely into `dev`, use
free Deploy Previews to verify, and spend production deploys
on batched releases, not one change at a time. Do not trigger
extra production deploys (redeploys, env changes that rebuild,
no-op merges to `main`) without a reason worth 15 credits.

### Stage and Stripe gates: never flip casually

Production runs a rollout stage and a paid-unlock/Stripe gate
(see `docs/ROLLOUT.md` and `docs/ACCOUNT_UNLOCK.md`). Never
change the production stage, enable charging, or flip Stripe
from test to live (or off to on) without Jonathan's explicit
call for that specific change. Charging additionally waits on
the Utah tax registration being effective. Code may be built
and tested behind the gate on `dev`/previews; the gate itself
is Jonathan's decision, every time.

## Pull requests

- Title: conventional-commit style, same as commit messages
  (below), e.g. `feat: Laser card and smarter bots`. Release
  PRs say so: `release: dev to main (changelog v5)`.
- Description covers, briefly:
  - what changed and why;
  - exact test commands run and exact counts (pass/fail),
    naming any pre-existing failures instead of hiding them;
  - manual verification: which surface (dev preview, local
    build, phone/desktop), what was exercised, screenshots
    for visual changes;
  - docs/API currency check (below): which of `llms.txt`, the
    Developers page, `docs/`, WebMCP, and the changelog were
    updated, or why none applied;
  - anything deliberately not done, and follow-ups queued in
    `docs/DEV_PROCESS_QUEUE.md`.
- Keep PRs scoped to one item where practical. A batch Jonathan
  asked to combine is one PR, but say so in the description.
- Resolve merge conflicts locally and push the resolution;
  never use the GitHub web conflict editor.
- A merged PR is not a deployed release. Report the PR number,
  merge commit, and what still waits on a release or on
  Jonathan's manual pass.

## Commit messages

Conventional-commit prefixes, imperative, focused on why:

- `feat: ...` new behavior
- `fix: ...` bug fix
- `chore: ...` tooling/cleanup/tests with no behavior change
- `docs: ...` documentation only
- `release: ...` release preparation/merges

One logical change per commit where practical; a squashed or
merge commit message still follows the same convention.

## Testing

There is no GitHub Actions CI: the only workflow was removed
2026-12-26 because Actions runs were billing-blocked and not
running. Do not add a workflow back, and do not design process
(tagging, checks, releases) around one. Tests run locally and
the PR reports exact counts.

- Unit tests (Vitest) for logic and utilities:
  `npm run test:unit`
- E2E regression (Playwright, MSW-mocked backend):
  `npm run test:e2e:regression`
  This suite mocks every backend function. Never run E2E
  against production (robits.fun) and never point tests at
  the production database. The full-stack specs in `tests/`
  are a separate suite against a real backend; they are not
  the regression gate.
- Build: `npm run build` must pass. `npm run check` runs the
  full local validation (build, functions build, unit, E2E)
  when time allows; at minimum run the unit suite, the
  relevant regression specs, and the build for every PR.
- New behavior and bug fixes come with tests at the level
  that can actually catch a regression: pure decision logic
  in unit tests, user-visible flows in the MSW regression
  suite. A passing test is not a substitute for manual
  verification of the exact surface (below).

### Accessibility

Full accessibility, including blind playability, is a release
requirement, not a nice-to-have. The regression suite carries
axe specs (zero critical/serious violations) and keyboard-only
full-turn play; both must keep passing. New UI needs labels,
focus handling, and a keyboard path, and visual changes are
checked in every enabled theme where contrast could break.

### Manual testing on the exact surface

Verify the change where players will meet it: the dev deploy
or PR Deploy Preview for web changes, the real mode/flow
(arcade vs multiplayer, signed in vs signed out, phone vs
desktop) the change touches. Restyles must not hide existing
features; check the surrounding controls still exist and work.
Report what was actually exercised, and name what could not
be verified instead of claiming it.

## Docs, API, webhook, WebMCP, and llms.txt currency

Every feature PR keeps the public/agent-facing descriptions
true in the same PR. If a change touches commands, cards,
hazards, endpoints, webhook behavior, or WebMCP tools, update
all that apply:

- `public/llms.txt` (agent-facing game description)
- the Developers page (`src/components/DevelopersPage.tsx`)
- the relevant `docs/` file (API, unlock/webhook behavior in
  `docs/ACCOUNT_UNLOCK.md`, rollout in `docs/ROLLOUT.md`, ...)
- WebMCP tool definitions/descriptions
  (`src/services/webmcp.ts`)
- `CHANGELOG.md` + `src/changelog.ts` if players should hear
  about it at the next release (see Changelog)

Docs have drifted before (disabled cards described as live);
treat a stale description as a bug in the PR that caused it.
Disabled or unreleased features are never described as
available.

## Changelog management

Player-facing release notes live in `src/changelog.ts`
(`CHANGELOG_ENTRIES`, what the app renders) mirrored exactly
in `CHANGELOG.md`. A unit test enforces the mirror.

- Bump the version only for a `dev` -> `main` release that
  players should hear about: add one entry at the top with
  `version` = previous + 1, the release date, a title, and
  plain-language changes, mirrored in `CHANGELOG.md`.
- Dev-only work (process, docs, tests, internal cleanup) does
  not bump the version and does not add an entry. The next
  player-facing release collects everything since the last
  entry into its one announcement.
- Copy must be accurate for what actually ships in that
  release: no disabled cards, no unreleased modes, no
  duplicated clauses.
- Announcement mechanics: on production hosts only, signed-in
  players see the modal once per version (seen state in
  `users.last_seen_changelog_version`); signed-out visitors
  see it once per version per device (seen state in
  localStorage, key `robits_last_seen_changelog_version`).
  Both queue out of game/auth/unlock/challenge paths instead
  of interrupting. Dev/preview/local never show it on their
  own and never record seen state, because accounts and the
  database are shared with production; preview with
  `?changelogPreview=1` (dismissal records nothing, signed in
  or out). Full detail in `CHANGELOG.md`.
- Why localStorage for signed-out, not a cookie: the seen
  version is only ever read by the client, so a cookie would
  send it to the server on every request for no benefit, and
  would need expiry/SameSite/consent care that localStorage
  does not. localStorage is origin-scoped, which also means a
  dev/preview origin physically cannot consume the production
  announcement (the production-host gate is the second lock).
  The trade-off is accepted: seen state is per device/browser,
  so clearing storage or switching devices shows the current
  announcement once more, and dismissing signed out then
  signing in (or the reverse) can show it once more, because
  the database and localStorage are deliberately not synced.
  Signed-in behavior is unchanged: the database value follows
  the account across devices, and new accounts start stamped
  with the current version.

## Release tagging

Tag every `dev` -> `main` release merge so the exact
production tree is findable later:

- Tag name: `v<changelog-version>` when the release bumps the
  changelog (e.g. `v4`), matching what players saw. A release
  with no changelog bump (hotfix, infra) uses
  `release-YYYY-MM-DD` (add `-2`, `-3` for a second same-day
  release).
- Annotated tag on the `main` merge commit, created at release
  time (right after the release PR merges and the production
  deploy is confirmed), with a short message: release title,
  changelog version if any, and a link to the release PR.
- Who creates it: whoever Jonathan has merge the release
  (Mica, Douglas, or Jonathan himself) creates the tag in the
  same sitting, after his explicit release call. Tagging is
  manual (no GitHub Actions); a GitHub Release entry with the
  changelog text is welcome but optional, the tag is the
  record.
- Tags are never moved or reused. If a release is reverted,
  the fix is a new release with a new tag.

## Queue

`docs/DEV_PROCESS_QUEUE.md` holds process improvements that
are decided or captured but not yet done. When an item lands,
mark it done there (with the PR) in the same PR; when new
process debt is spotted, add it there instead of expanding
the current PR.
