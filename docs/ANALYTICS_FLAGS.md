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
| `login_completed` | login form succeeded | `method`, `invite_redeemed` |
| `tutorial_started` | tutorial overlay mounts | `start_step` |
| `tutorial_completed` | Finish on last step | `step` |
| `tutorial_skipped` | Skip tapped | `step` |
| `arcade_started` | new arcade game initialized | `bot_count`, `authenticated` |
| `arcade_completed` | a robot reaches `coinsToWin` in arcade (not tutorial/scenario) | `won`, `turns`, `bot_count`, `player_coins`, `authenticated` |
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
| `friend_removed` | friend removed | `source` |
| `user_blocked` / `user_unblocked` | block/unblock from a profile | `source` only. Never target username/id. |
| `active_games_toggled` | Active Games accordion on own profile opened/closed | `open`, `games_bucket` |
| `account_deleted` | **not wired yet** (see gaps) | planned: none |
| `analytics_consent_granted` | consent granted | `consent_surface` (`banner`/`settings`), `route` (template) |


## Expanded behavior events (2026-12-21)

Every event also carries coarse device context (`device_type`,
`viewport_bucket`, `input_modality`, `touch_capable`) in addition
to `host`/`environment` and first-touch attribution. The anonymous
`distinct_id` joins events from one consented browser over time;
it is never joined to username/email/account id, and
`$process_person_profile=false` remains set. Treat cohorts as
anonymous browsers, not people: one person can appear on phone +
desktop, and clearing storage/opting out starts a new id.

New/expanded events:

| Area | Events | Key properties |
|---|---|---|
| Session/funnel | `session_started`, `cta_clicked`, `dashboard_viewed`, `login_started`, `login_failed` | route template, cta, surface, authenticated, actionable/my-games buckets |
| Tutorial | `tutorial_step_viewed`, `tutorial_step_completed` (+ existing started/completed/skipped) | step, total_steps, progress_bucket |
| Matchmaking | `match_create_started`, `match_create_failed`, `match_join_failed`, `match_left`, `match_cancelled` (+ enriched created/joined/started/completed) | settings, specials/hazards lists as coarse slugs, deadline, humans_only, fill_with_bots, source, host_is_bot, human/bot/player counts, outcome, coins |
| Programming | `program_started`, `program_submitted`, `program_submit_failed`, `turn_resolved` | mode, turn, authored counts for forward/turn_left/turn_right/stay/shoot/shield/blast/mine/laser (legacy) and card_backward/card_shoot/card_shield/card_blast/card_mine/card_laser, special_count, used_stay, used_special, first/last command, empty/filled-stay slots, adds/removes/clears/edits, draft_restored, time_to_program_bucket, player/bot counts, grid/coins/specials available, coins delta/leader; `turn_resolved` also carries aggregate hazard outcome counts only (bullet hits/pushes/chain pushes/push-blocked, mine placements/explosions, lightning rerolled/shocks, spawner spawns) with no positions, robot ids, or hidden-mine locations |
| Playback/rematch | `playback_started`, `playback_skipped`, `playback_completed`, `rematch_offered`, `rematch_opted_in`, `rematch_started` | mode, turn, auto_skip, skipped, spectator, won, existing/started |
| UI discovery | `game_info_opened`, `sidebar_section_toggled`, `intel_opened`, `tile_callout_opened`, `board_zoomed`, `board_centered`, `program_panel_toggled` | surface (desktop_sidebar/desktop_rail/circle_bar/mobile_modal/match_room/board_toolbar), section, open, tile_kind (hazard/lightning/robot/coin/wall/mine/bullet/clear; mine only for the viewer's own visible mine), action. Zoom/center/tile kinds dedupe once per page load per kind/action. Desktop sidebar sections default open, so initial visibility is not an open; toggles measure active use. |
| Challenge links | `challenge_created`, `challenge_link_copied`, `challenge_viewed`, `challenge_accepted`, `challenge_match_started`, `challenge_match_finished`, `challenge_reshared` | kind (arcade/multiplayer), source (results/profile/bot_seed/instagram/itch/agent/reshare/direct), recipient state, target/player coins, outcome, turns. Never challenge id, username, or email. |
| Social/invites | `invite_sent`, `invite_link_copied`, `invite_accepted`, enriched `friend_added`/`friend_removed`, `user_blocked`/`user_unblocked` | surface/source, player/outstanding counts, friends bucket. Never target username/id or invite code. |
| Settings/profile | `settings_changed`, `profile_viewed`, `push_enabled`, `push_disabled`, `push_permission_result`, `notification_opened`, `notification_clicked` | setting category + coarse value (theme id/mode, enabled, push_type), profile_kind own/other/bot, notification_type, unread bucket. Analytics opt-out itself is never reported. |
| Friction | `api_error`, create/join/program failure events | surface, error_kind, status_bucket. Never error message/free text. |
| Arcade | enriched `arcade_started`, `arcade_exited` | bot/grid/coins/specials/hazards, turn, player coins, terminated |

`program_submitted` counts are authored commands only. Empty slots
are reported separately (`empty_slots`, `filled_stay_count`), so
explicit Stay use is not inflated by padding. Exact command
sequence, board positions, game ids, names, and messages are never
sent.

### PostHog insights to build

Filter every insight to `environment = production` for launch
numbers (dev/preview for testing). Use unique `distinct_id` for
people/browser counts; raw events for volume.

1. **Signup funnel:** `session_started` -> `landing_viewed` ->
   `cta_clicked` (cta=register/tutorial/arcade_start) ->
   `register_started` -> `register_completed` -> `tutorial_completed`
   -> `arcade_started` -> `lobby_viewed` -> match created/joined.
   Break down by acquisition_source, device_type.
2. **Create vs join:** trends for `match_created`, `match_joined`
   (breakdown source, host_is_bot), `match_started`,
   `match_completed`; ratio joined/created and started/created.
   Lobby supply: `lobby_viewed` open_games_bucket +
   bot_hosted_open_bucket vs create/join conversion.
3. **Command mix:** sum of forward/turn/stay/each special counts on
   `program_submitted`, divided by sum command_count; breakdown by
   mode, turn bucket, device_type, specials_available. Separate
   explicit `stay_count` from `filled_stay_count`. Power-user cut:
   distinct_ids in top decile by program_submitted count.
4. **UI discovery:** unique distinct_ids and events for
   `game_info_opened`, `intel_opened`, `sidebar_section_toggled`
   (section/open), `tile_callout_opened` (tile_kind),
   `board_zoomed`, `board_centered`, `program_panel_toggled`,
   divided by `program_started` uniques; breakdown device_type/surface.
5. **Active anonymous cohorts:** DAU/WAU/MAU from `session_started`
   uniques; sessions per distinct_id; active days per distinct_id;
   matches per distinct_id (created+joined), programs per
   distinct_id, arcade vs multiplayer share, creator vs joiner,
   tutorial completers vs skippers, rematch opt-in rate.
   Cohort definitions: new (first session_started in window),
   returning (session in prior 7d), power (top 10% programs or
   matches), multiplayer-active (match_joined/created >=1),
   arcade-only, UI explorers (game_info/intel opened).
6. **Retention:** first `session_started` cohort -> return
   session_started / program_submitted / match_joined on day 1/7/30.
7. **Friction:** register/login/create/join/program failure rates,
   tutorial step drop-off (`tutorial_step_viewed` by step),
   playback skip rate, match_left/cancelled rate, api_error by surface.
8. **Settings/preferences:** `settings_changed` by setting/value,
   theme share, auto-skip, hazard animations, bot speech, push
   enable/permission result, email updates. Use to fit defaults to
   active users without identifying them.

Example HogQL (production, last 30 days) for command mix:

```sql
SELECT
  sum(toFloat(properties.forward_count)) AS forward,
  sum(toFloat(properties.stay_count)) AS explicit_stay,
  sum(toFloat(properties.filled_stay_count)) AS filled_stay,
  sum(toFloat(properties.shoot_count)) AS shoot,
  sum(toFloat(properties.shield_count)) AS shield,
  sum(toFloat(properties.blast_count)) AS blast,
  sum(toFloat(properties.mine_count)) AS mine,
  sum(toFloat(properties.laser_count)) AS laser,
  sum(toFloat(properties.card_laser_count)) AS card_laser,
  sum(toFloat(properties.command_count)) AS commands,
  count() AS programs,
  count(DISTINCT distinct_id) AS browsers
FROM events
WHERE event = 'program_submitted'
  AND properties.environment = 'production'
  AND timestamp >= now() - INTERVAL 30 DAY
```

Example active-browser pattern table: group events by distinct_id
over 30 days with counts of session_started, program_submitted,
match_created, match_joined, arcade_started, game_info_opened,
intel_opened; then segment by deciles in PostHog/SQL. Do not export
or join distinct_ids to account data.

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

Caveats: consent rate biases every funnel and its denominator is
unknowable by design (see Consent denominator; report grant volume
by channel alongside);
`match_started`/`match_completed` fire per observing player, so
count unique distinct_ids, not raw events, for match volume;
webhook `unlock_completed` joins only consented browsers, so
Stripe remains the revenue source of truth.

### Known gaps

- `account_deleted`: self-service deletion is a separate PR.
  When it lands, fire `account_deleted` on success, then clear
  the anonymous id and consent on that device.
- Refund/dispute revocation has no event; add
  `unlock_revoked` server-side if churn analysis is ever needed.
  It cannot join a browser funnel (no metadata on charge events),
  so it would be aggregate-only.

## Host / environment (every event)

Every event, client and server, carries `host` and `environment`
so production traffic can be split from dev/preview in PostHog
(the capture API sends no `$host`/`$current_url` of its own).
`host` is the hostname only (`window.location.hostname` on the
client; the `APP_URL`/`URL` hostname for the server webhook
event) — never a full URL, path, or query. `environment` is
derived deterministically from the hostname in
`src/analyticsEnvironment.ts` and overrides any call-site value:

| Host | `environment` |
|---|---|
| `robits.fun`, `www.robits.fun` | `production` |
| `dev--robits.netlify.app` | `dev` |
| `deploy-preview-*--robits.netlify.app`, other `*--robits.netlify.app` branch deploys | `preview` |
| `localhost`, `*.localhost`, `127.0.0.1`, `::1` | `local` |
| anything else / unknown | `other` |

Filter funnels on `environment = production` for launch numbers;
events captured before this shipped have neither property.

## Attribution (UTM / ref / referrer)

Every consented event carries first-touch acquisition properties,
merged under the call site's own props in `track()`:

- `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`,
  `utm_term`: read from the landing URL only when the value is a
  short lowercase slug (`[a-z0-9][a-z0-9._-]{0,63}`). Click ids
  (`gclid`, `fbclid`, `utm_id`) are never read; free text, emails,
  and over-length values are dropped.
- `referrer_host`: the referring site's host only (`itch.io`),
  `www.` stripped, path/query dropped, same-host referrers ignored.
- `acquisition_source` + `attribution_kind`: one coarse channel
  label, best signal first: `utm_source` (`utm`), else a `?ref=`
  slug (`ref`, e.g. `?ref=producthunt`), else `referrer_host`
  (`referrer`), else `direct`.

Consent lifecycle: attribution is read into memory only on the
first page view (`captureAttribution` in `trackPageView`), never
persisted or sent while consent is unknown, discarded on denial
(later page views do not re-capture while denied), and stored in
localStorage (`robits_attribution`) only after a grant.
First-touch wins across sessions: a stored attribution is never
overwritten by a later campaign link, and opting out deletes it
with the anonymous id. The privacy policy and consent banner copy
disclose this. Tag promotion links accordingly, e.g.
`robits.fun/?utm_source=itch&utm_medium=store&utm_campaign=launch`
or `robits.fun/?ref=producthunt`.

Limits: a player who lands, declines, and later grants from
Profile settings reports `direct` (the declined capture is gone
by design). Attribution joins only consented browsers, so channel
volumes are consent-biased like every other funnel.

## Consent denominator (why there is no decline count)

The consent rate's denominator (granted + denied) cannot be
measured from the client without breaking the promise the banner
and privacy policy make: declining sends no analytics events and
declining itself is not reported. A server aggregate counter
endpoint (POST on decline, increment a row, store nothing else)
was considered and rejected for now:

- The request itself is traffic generated by the act of refusing,
  and it lands in Netlify function logs with an IP and timestamp
  even if the counter row stores neither. That contradicts the
  current privacy copy verbatim ("no analytics events are sent...
  declining itself is not reported to us"); shipping it would
  require rewriting that copy to disclose aggregate decline
  counting and getting that change approved as a policy change,
  not an analytics tweak.
- DNT/GPC browsers never see a decision to count, so the counter
  would still miss the most privacy-conscious segment and the
  rate would be biased upward.
- An unauthenticated counter is trivially forgeable/spammable and
  needs a new table, migration, and rate limiting for a number
  that is directional at best at current volume.

What is implemented instead, the measurable side of the
denominator: `analytics_consent_granted` carries
`consent_surface`, the route template where consent was given,
and the acquisition attribution above, so grant volume breaks
down by channel and surface. To estimate a consent rate without
new client tracking, compare unique `analytics_consent_granted`
distinct_ids against aggregate landing page loads from hosting
logs/analytics (operational data already collected; bots and
repeat visits make it an estimate, and it must stay aggregate,
never joined per-visitor). Report funnels as "of consented
players" until/unless Jonathan approves the policy change above.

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
