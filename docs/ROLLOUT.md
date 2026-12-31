# Staged rollout

Netlify environment variables are the stage ceiling and emergency kill
switches. PostHog flag narrowing is opt-in and off by default
(`ROLLOUT_POSTHOG_NARROWING` / `VITE_ROLLOUT_POSTHOG_NARROWING`):
the created stage flags sit at 0%, so honoring a known-false flag by
default would block analytics-consenting players from a stage Netlify
already opened. Only enable narrowing deliberately, after the flags
carry real release conditions. Even then, flags can only narrow
exposure inside a stage Netlify already allows; they cannot raise the
stage, override a kill switch, or open paid checkout early.

## Stages

| Stage | Name | Open |
|---|---|---|
| 0 | Arcade beta | Arcade + tutorial |
| 1 | Invited multiplayer | Admin invite codes, friends, multiplayer matches |
| 2 | Paid unlock | $2.99 one-time Stripe unlock for the public |
| 3 | Public promotion | Promotion / multiplayer push |

Arcade and tutorial stay free at every stage.

## Netlify contexts

Set both server and client variables for each context. Client values are
baked at build time, so changing a stage requires a redeploy of that
context. Server values apply to functions on the next deploy as well.

| Context | `ROLLOUT_STAGE` | `VITE_ROLLOUT_STAGE` | Purpose |
|---|---:|---:|---|
| production | 1 | 1 | Free beta (stage 1 release, 2026-12-18); unlock gate OFF, so accounts are free/grandfathered, paid unlock and promotion stay locked |
| branch-deploy (`dev`) | 2 | 2 | Test paid unlock with Stripe test mode (gate on) |
| deploy-preview | 2 | 2 | Test paid unlock with Stripe test mode |
| dev (local) | 3 | 3 | Full local matrix |

Kill switches, all default `false`:

- `ROLLOUT_KILL_MULTIPLAYER` / `VITE_ROLLOUT_KILL_MULTIPLAYER`
- `ROLLOUT_KILL_PAID_UNLOCK` / `VITE_ROLLOUT_KILL_PAID_UNLOCK`
- `ROLLOUT_KILL_PROMOTION` / `VITE_ROLLOUT_KILL_PROMOTION`

Killing multiplayer also kills paid unlock. Arcade remains available.
The kill switch (and dropping below stage 1) stops existing matches
server-side, not just new lobbies: create, join, invite, rematch
create/opt-in, start, and submit-moves all return 403 `rollout_gate`
for multiplayer games, and turn-reminder notifications pause.
Singleplayer arcade submits are never gated; reads and leave/terminate
stay open so players can see the paused state and exit.

The account-unlock gate remains separate: `ACCOUNT_UNLOCK_ENABLED` and
`VITE_ACCOUNT_UNLOCK_ENABLED` must also be on for locked accounts and
checkout. Rollout stage 2 does not enable Stripe by itself.

## PostHog flags

Create these boolean flags in the Robits PostHog project:

- `robits_stage1_invited_multiplayer`
- `robits_stage2_paid_unlock`
- `robits_stage3_promotion_push`

Use release conditions for tester cohorts or percentages. Flag lookup
is consent-gated with analytics: no consent, Do Not Track, Global
Privacy Control, no provider key, offline, or a missing flag means
unknown, and the Netlify stage decides. With narrowing off (the
default), no rollout flag lookup happens and a 0% flag cannot block
stage 1. With narrowing explicitly on, a known false flag narrows the
stage for that browser. Server endpoints always enforce the Netlify
stage, so a client flag can never grant access early.

Analytics stays privacy-first: no autocapture, no session replay, no
person profiles, no GeoIP, anonymous distinct id only after consent.
Funnel events include the rollout stage where relevant so stage 0 to 1
to 2 conversion can be compared without identifying players.

## Manual stage matrix

Test on dev/preview before promoting production:

1. Stage 0: arcade/tutorial work; lobby, friends, create/join match,
   invite redeem, and paid checkout are blocked with beta copy.
2. Stage 1: admin invite redeem works; unlocked tester can use lobby,
   friends, create/join/invite/rematch; paid checkout stays blocked.
3. Stage 2: locked account sees $2.99 one-time checkout; Stripe test
   payment unlocks via webhook; invite redeem still works.
4. Stage 3: promotion copy/flags open; multiplayer and paid unlock
   remain open.
5. Kill switches: multiplayer kill blocks matches and paid unlock;
   paid kill blocks checkout only; promotion kill blocks promotion
   only; arcade still works in every case.
6. PostHog: with narrowing off (default), consent plus a 0%/false
   flag leaves Netlify stage behavior unchanged; with narrowing on,
   consent, and a false flag, UI narrows; without consent or with
   PostHog unreachable, Netlify stage behavior is unchanged.

## Promotion rule

Test the next stage on dev or a deploy preview first. Only then change
production Netlify env and redeploy production. Production moves to
stage 1 (invited multiplayer, free beta) with the 2026-12-18 release;
stage 2 (paid unlock) and stage 3 (promotion) stay locked until
Jonathan explicitly promotes them. PostHog narrowing stays off.

<!-- dev deploy retry after transient Netlify GitHub connection error -->
