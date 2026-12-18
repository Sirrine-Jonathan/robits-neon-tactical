# Event tracking + feature flags evaluation (Dec 2026)

Goal: admin visibility into product events, feature flags, and split
testing for a small Netlify/React game, free tier first, privacy
respecting, no paid signup.

## Options

| Provider | Free tier (checked Dec 2026) | Events | Flags/experiments | Privacy / fit |
|---|---|---|---|---|
| **PostHog** (recommended) | 1M analytics events/mo, 1M flag requests/mo, no card, 1 project, 1yr retention | Yes, product + web analytics | Yes, flags + experiments on same meter | Open source, self-host option, EU/US cloud. Disable autocapture + session replay to keep it lean/private. Works from browser fetch, no SDK required. |
| GrowthBook | Starter free: 3 users, 1 project, unlimited flags/experiments/traffic, 1M CDN req/mo | No (warehouse-native analysis; bring your own event data) | Excellent flags + experiments | Open core (MIT). Best if events already land in a warehouse; we have Neon Postgres only, so extra plumbing. |
| Flagsmith | Free: 50k requests/mo, 1 team member, unlimited flags/segments | No | Flags + remote config; experiments limited on free | BSD-3 open source, self-host free. Request cap is the constraint. |
| Unleash | No free hosted tier (14-day trial); open-source self-host free | No | Mature flags, enterprise controls | AGPL. Cloud $75/seat/mo. Self-hosting is ops we do not need. |

## Recommendation

PostHog free tier, one provider for events + flags + experiments.
GrowthBook is the runner-up if experimentation outgrows PostHog and
events move into a warehouse. Flagsmith/Unleash add a second system
without event analytics.

## What is implemented

`src/analytics.ts`: internal `track(event, props)` and
`isFlagEnabled(flag)` abstraction. Nothing is sent unless env vars
opt in. No SDK dependency: PostHog capture/decide HTTP APIs via
fetch, anonymous rotating distinct_id, no username/email/PII.
Local overrides for dev: `VITE_FLAGS=flag_a,flag_b` or localStorage
`robits_flags` JSON.

`src/components/AdminAnalyticsPlaceholder.tsx`: admin view
placeholder showing provider/config state. Wire into admin UI when
convenient.

Suggested events (coarse, non-identifying): `game_created`
(specials count, hazards count, grid size), `game_joined`,
`turn_locked` (command count), `special_used` (special id),
`game_completed` (turns), `invite_sent`, `push_enabled`.

## Setup steps (maintainer, free)

1. Create a PostHog account/project (free plan, no card). Choose
   US or EU cloud; EU if privacy posture matters more.
2. In PostHog project settings, copy the project API key (public
   client key, safe in browser).
3. Netlify env vars (site settings, all contexts or branch-deploy
   first): `VITE_ANALYTICS_PROVIDER=posthog`,
   `VITE_POSTHOG_KEY=<project key>`, optionally
   `VITE_POSTHOG_HOST=https://eu.i.posthog.com` for EU cloud.
4. Redeploy dev, confirm events arrive in PostHog Live events.
5. Create flags in PostHog, read them with `isFlagEnabled("name")`.
   Flags default off until decide response loads; local overrides
   win for testing.
6. Privacy: keep autocapture/session replay off (not enabled by
   this integration), add a short analytics note to privacy copy,
   honor Do Not Track / opt-out before enabling in production.

## Notes / pushback

- Split testing needs enough players for significance; at current
  scale flags are for gradual rollout/kill switches first.
- Profile special "hits" stats are best-effort from turn_results
  execution logs; a proper event table (special_used/special_hit
  rows written at execution) would make hits exact and feed admin
  analytics from our own DB. Recommended follow-up migration.


## Rollout stages

See `docs/ROLLOUT.md`. Netlify stage is the ceiling; PostHog flags only narrow after consent and never raise the stage.
