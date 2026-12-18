# Analytics + feature flags (PostHog, consent-gated)

Status (2026-12-18): the Robits PostHog project exists on US cloud
with the three stage flags created at 0% / off, and the project key
is installed in the Netlify dev / branch-deploy / deploy-preview
contexts (consent flow verified on dev). Production enablement is
part of the stage 1 release: install the same key in the production
context with `VITE_POSTHOG_HOST=https://us.i.posthog.com`, keep
autocapture and session replay off in project settings, and keep
flag narrowing off (see `docs/ROLLOUT.md`) so the 0% flags cannot
block invited multiplayer. The privacy policy names PostHog (US),
consent, the anonymous id, and the opt-out, effective 2026-12-18.

## Privacy model (non-negotiable defaults)

- **Two gates, both required.** Env opt-in
  (`VITE_ANALYTICS_PROVIDER=posthog` + `VITE_POSTHOG_KEY`) AND
  player consent from the banner or Profile > Settings > Privacy.
  Unknown/denied consent, Do Not Track, and Global Privacy Control
  all mean: no capture, no flag decide request, no anonymous id
  created or stored.
- **No autocapture, no session replay, no person profiles, no
  GeoIP.** Capture is a hand-rolled `fetch` to PostHog's capture
  API with `$process_person_profile: false` and
  `$geoip_disable: true`. There is no PostHog SDK in the bundle,
  so autocapture/replay cannot switch themselves on; keep them
  off in project settings anyway.
- **Anonymous identity only.** `distinct_id` is a random UUID
  created after consent, never username/email/account id. Opting
  out deletes it. Page views carry route templates
  (`/game/:gameId`), never raw ids or usernames.
- **Property sanitizer.** `sanitizeAnalyticsProps` drops
  identifying keys (email, username, ids, codes, tokens) and any
  free-text/email-shaped string, so a careless call site cannot
  leak PII. Call sites pass only coarse enums, counts, booleans.
- **GTM follows the same consent.** The Google Tag Manager loader
  in `index.html` now requires a real `VITE_GTM_ID`, stored
  consent = granted, and no DNT/GPC signal. Granting consent takes
  effect on the next page load. Existing `dataLayer` pushes are
  harmless no-ops while GTM is not loaded. Note some legacy
  dataLayer events include ids/usernames; they only leave the
  browser if GTM is configured and consented, and should be
  scrubbed before GTM is ever enabled in production.
- **Consent copy** lives in `src/components/AnalyticsConsent.tsx`.
  Declining is one tap, equal prominence, no dark pattern. The
  privacy policy names PostHog (US cloud), consent, the anonymous
  id, no autocapture/replay, and the opt-out (effective 2026-12-18).

## Event taxonomy

All events are typed in `src/analytics.ts` (`ANALYTICS_EVENTS`);
adding one is a deliberate taxonomy change, not a string literal.

| Event | Fires when | Properties |
|---|---|---|
| `landing_viewed` | `/` viewed | `route` |
| `page_viewed` | any other route viewed | `route` (template) |
| `register_started` | register form submitted | `method`, `has_invite` |
| `register_completed` | account created + signed in | `method`, `invite_redeemed` |
| `register_failed` | register rejected | `method` |
| `tutorial_started` | tutorial overlay mounts | `start_step` |
| `tutorial_completed` | Finish on last step | `step` |
| `tutorial_skipped` | Skip tapped | `step` |
| `arcade_started` | new arcade game initialized | `bot_count`, `authenticated` |
| `arcade_completed` | **not wired yet** (see gaps) | planned: `turns`, `won` |
| `unlock_viewed` | unlock screen status loaded | `already_unlocked`, `checkout_configured`, `test_mode`, `checkout_result` |
| `unlock_checkout_started` | unlock button, before Stripe redirect | `test_mode` |
| `unlock_checkout_returned` | back from Stripe | `result` (`success`/`cancelled`) |
| `unlock_completed` | Stripe webhook grants entitlement (server) | `source=stripe_webhook` |
| `invite_redeemed` | invite code applied | `source` (`unlock_page`/`invite_link`) |
| `invite_redeem_failed` | code rejected on unlock page | `source` |
| `lobby_viewed` | lobby mounts | - |
| `match_created` | match created from lobby | `grid_size`, `max_players`, `coins_to_win`, `hazards_count`, `specials_count`, `turn_sequencing` |
| `match_joined` | joined from lobby | `source` |
| `match_started` | host starts, or player sees waiting->active | `role` (`host`/`player`) |
| `match_completed` | player sees active->completed | `turns` |
| `friend_added` | friend added | `source` |
| `friend_removed` | friend removed | - |
| `account_deleted` | **not wired yet** (see gaps) | planned: none |
| `analytics_consent_granted` | consent granted | - |

### Funnels to build in PostHog

1. **Acquisition:** `landing_viewed` -> `register_started` ->
   `register_completed` -> `tutorial_started` ->
   `tutorial_completed` -> `arcade_started`.
2. **Monetization:** `unlock_viewed` (already_unlocked=false) ->
   `unlock_checkout_started` -> `unlock_completed`; side path
   `unlock_viewed` -> `invite_redeemed`. `unlock_checkout_returned`
   with `result=cancelled` measures Stripe-page abandonment;
   success returns without a webhook `unlock_completed` flag
   webhook trouble.
3. **Multiplayer activation:** `lobby_viewed` ->
   `match_created`/`match_joined` -> `match_started` ->
   `match_completed`. A created-but-never-started gap is a
   waiting-room problem, not a marketing problem.
4. **Social:** `friend_added` per consented player; invite funnel
   is `register_completed` with `has_invite`/`invite_redeemed`.

Caveats: consent rate biases every funnel (report it alongside);
`match_started`/`match_completed` fire per observing player, so
count unique distinct_ids, not raw events, for match volume;
webhook `unlock_completed` joins only consented browsers, so
Stripe remains the revenue source of truth.

### Known gaps

- `arcade_completed`: win detection is render-derived in
  `BattleArena` (shared with multiplayer); wiring needs a
  deduped effect keyed on the winning robot. Taxonomy reserved.
- `account_deleted`: self-service deletion is a separate PR.
  When it lands, fire `account_deleted` on success, then clear
  the anonymous id and consent on that device.
- Refund/dispute revocation has no event; add
  `unlock_revoked` server-side if churn analysis is ever needed.
  It cannot join a browser funnel (no metadata on charge events),
  so it would be aggregate-only.

## Webhook join (how unlock_completed stays consent-safe)

The browser sends its anonymous distinct_id with the checkout
request only when analytics is configured and consent was granted.
The server validates it as a UUID and stores it in Stripe session
metadata (`analytics_distinct_id`). The signature-verified webhook
emits `unlock_completed` against that id only when present, with
no user/customer/payment identifiers. No consent = no id = no
event; entitlement behavior is unchanged either way.

## Maintainer setup (manual, ~10 minutes)

Account creation is the maintainer's: it needs an email and a
password only he should set. Nothing here can or should be
automated with his credentials.

1. Go to posthog.com, sign up (free plan, no card). Choose
   **EU cloud** for the stronger privacy posture (or US; then use
   the US host below). Create one project, e.g. "Robits".
2. Project settings: confirm **autocapture off**, **session
   replay off**, and enable **"Discard client IP data"** if
   offered. Set data retention to the shortest that is useful
   (free tier is up to 1 year).
3. Copy the **Project API Key** (`phc_...`). It is a public
   client key, safe in browser code; it is not the personal API
   key, which must never ship.
4. Netlify site settings > Environment variables. Start with the
   **branch deploy / dev context only**, not production:
   - `VITE_ANALYTICS_PROVIDER=posthog`
   - `VITE_POSTHOG_KEY=phc_...`
   - `VITE_POSTHOG_HOST=https://eu.i.posthog.com` (EU) or
     `https://us.i.posthog.com` (US)
   - `POSTHOG_PROJECT_KEY=phc_...` (same key; server webhook)
   - `POSTHOG_HOST=` same host as above
5. Redeploy dev. Visit it, accept the consent banner, play a
   tutorial/arcade game, and confirm events in PostHog
   **Live events** with anonymous distinct_ids and no usernames.
   Decline in a private window and confirm nothing arrives and
   no `robits_anon_id` is stored.
6. Test checkout in Stripe test mode with consent granted;
   confirm `unlock_completed` lands from the webhook. Repeat
   without consent; confirm entitlement still flips and no
   `unlock_completed` is sent.
7. Build the four funnels above. Only then consider production:
   privacy policy updated, consent banner copy reviewed, env
   vars promoted to the production context, and a production
   release approved as usual. Enabling analytics is a release
   decision, not a config accident.

## Feature flags

`isFlagEnabled(flag)` reads local overrides first
(`VITE_FLAGS=flag_a,flag_b` or localStorage `robits_flags` JSON),
which never leave the browser. Remote PostHog decide requests
follow the same consent gate as events, so flags default off for
non-consenting players: use flags for gradual rollout/kill
switches among consenting players, never for paywall or safety
gating. Split testing needs far more players than Robits has;
treat experiments as directional until volume says otherwise.

## Provider evaluation (Dec 2026, retained)

| Provider | Free tier | Events | Flags/experiments | Fit |
|---|---|---|---|---|
| **PostHog** (chosen) | 1M events/mo, 1M flag requests/mo, no card, 1 project | Yes | Yes, same meter | Open source, EU/US cloud, capture API needs no SDK |
| GrowthBook | Starter free, unlimited flags | No (warehouse-native) | Excellent | Needs an event warehouse we do not have |
| Flagsmith | 50k requests/mo, 1 seat | No | Flags + remote config | Request cap is the constraint |
| Unleash | No free hosted tier | No | Mature | Self-host ops we do not need |

## Rollout stages

See `docs/ROLLOUT.md`. Netlify stage is the ceiling. Flag narrowing
is opt-in and off by default, so the created flags
(`robits_stage1_invited_multiplayer`, `robits_stage2_paid_unlock`,
`robits_stage3_promotion_push`, all off / 0%) do not block stage 1
invited multiplayer for analytics-consenting players. Enable
`VITE_ROLLOUT_POSTHOG_NARROWING=true` only deliberately, after the
flags carry real release conditions; even then flags only narrow
after consent and never raise the stage.
