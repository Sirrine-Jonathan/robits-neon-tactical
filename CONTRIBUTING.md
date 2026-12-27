# Contributing to Robits

Thanks for helping build Robits. This is the short version;
[`docs/DEV_PROCESS.md`](./docs/DEV_PROCESS.md) is the full
process and wins if the two ever disagree. AI agents should
also read [`AGENTS.md`](./AGENTS.md).

This repository is public: never commit secrets, tokens, or
connection strings. They live in Netlify/Neon environment
variables only.

## Setup

```bash
git clone https://github.com/Sirrine-Jonathan/robits-neon-tactical.git
cd robits-neon-tactical
npm install
cp .env.example .env   # fill in your own Neon/JWT values
npm run run            # netlify dev: Vite frontend + functions
```

`npm run dev` runs just the Vite frontend. See
[`ENVIRONMENT_WORKFLOW.md`](./ENVIRONMENT_WORKFLOW.md) for
dev/prod environments and database migrations. Never point
local work or tests at the production database.

## Commands

```bash
npm run build                  # production build (must pass)
npm run test:unit              # Vitest unit suite
npm run test:e2e:regression    # Playwright + MSW regression suite
npm run check                  # full local validation
```

There is no CI: GitHub Actions was removed (billing-blocked),
so tests run locally and PRs report exact pass/fail counts.
E2E is MSW-mocked only, never against production.

## Process in one paragraph

Branch off up-to-date `dev` (`feature/`, `fix/`, `chore/`,
`docs/`, or `release/` prefix), implement with tests, verify
manually on the exact surface players use (dev deploy or PR
preview, real mode, signed in/out as relevant), and open a PR
into `dev` with a conventional-commit title (`feat:`, `fix:`,
`chore:`, `docs:`), exact test counts, and a docs-currency
check. `main` is production: it only receives batched
`dev` -> `main` release PRs on Jonathan's explicit call,
because each production deploy costs Netlify credits. Never
push `main`, never flip the production stage/Stripe gate, and
keep `public/llms.txt`, the Developers page, `docs/`, WebMCP,
and the changelog true in the same PR that changes behavior.
Accessibility (including blind/keyboard playability) is a
release requirement.

Full detail, including changelog versioning and release
tagging: [`docs/DEV_PROCESS.md`](./docs/DEV_PROCESS.md).
Open process improvements:
[`docs/DEV_PROCESS_QUEUE.md`](./docs/DEV_PROCESS_QUEUE.md).
