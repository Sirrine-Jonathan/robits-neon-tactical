# Account unlock ($2.99 one-time, Stripe)

Arcade mode and the tutorial are free for everyone. When the gate is
enabled, a newly created account can log in and play arcade, but
multiplayer, friends, and profile customization stay locked until the
account is unlocked by:

- a one-time **$2.99** Stripe hosted Checkout payment (not a
  subscription), confirmed by webhook, or
- a unique, single-use invite code issued by the Robits admin
  (Enirrisky) from the Admin Dashboard. Only the admin can give away
  free accounts; regular unlocked accounts cannot issue codes. The
  admin issues batches of links (`/register?invite=ROBIT-...`, shown
  once, copy immediately) and can issue more batches anytime. Links
  auto-apply on register/login. There is no shared/static code.

Accounts that existed before the gate are grandfathered. API/WebMCP
created accounts land in the same locked state (they sync through
`auth-sync` like everyone else). A refund or dispute revokes a paid
unlock. Copy everywhere says one-time, arcade free, and what unlocks;
no ads or free-account claims.

## How it works

- Entitlement lives on `users` (`account_unlocked`, `unlock_source` in
  `grandfathered|stripe|invite|revoked`, Stripe ids) plus
  `account_invite_codes` (SHA-256 hashes only) and
  `stripe_unlock_events` (webhook idempotency). Migration:
  `drizzle/0009_account-unlock.sql`; it grandfathers existing rows.
  Columns are read via raw SQL (`netlify/functions/utils/entitlement.ts`)
  so the app works before the migration runs.
- Server guards (`lockedResponseIfLocked`, 403 `account_locked`) cover
  create/join/start game, submit-moves (multiplayer only),
  invite-player, friends, search-users, create-rematch, rematch-opt-in,
  change-username, and upload-profile-image. Arcade/tutorial endpoints
  are never guarded. Personal API tokens are denied on
  `account-unlock` itself.
- `POST /.netlify/functions/account-unlock` actions: `checkout`
  (returns hosted Checkout URL), `redeem`, and `issue-invites`
  (admin-only, 403 `admin_only` for everyone else, including unlocked
  accounts; `{count}` batch size 1-50, default 5).
  `GET` returns status; invite summary only for the admin.
- `POST /.netlify/functions/stripe-webhook` verifies the Stripe
  signature against the raw body and is the source of truth:
  `checkout.session.completed` / `async_payment_succeeded` with
  `payment_status=paid` grants; `charge.refunded` and
  `charge.dispute.created` revoke. The success redirect only polls.
  The `stripe_unlock_events` idempotency ledger is written in the
  same `db.batch` transaction as the grant/revoke, never before it,
  so a failed delivery retries and applies instead of being
  swallowed as a duplicate. Invite codes are consumed on redeem even
  while the gate is off (single-use means single-use in every stage).
- Stripe is called over its REST API (`utils/stripeUnlock.ts`); no SDK
  dependency and no secret in the repo. Test-mode product
  "Robits Account Unlock (one-time)" exists
  (`prod_VphVCByCtDXVjm`, price `price_1UsWjkApiliKVL0o5jWHyq5w`,
  $2.99, tax_behavior exclusive; created 2026-12-30, replacing the
  $1.99 test price `price_1Uo26AApiliKVL0onOcs0RRb`); that test price
  is the fallback only when a test-mode key (`sk_test_` or restricted
  `rk_test_`) is configured AND `STRIPE_UNLOCK_PRICE_ID` is unset for
  the context. Branch-deploy/deploy-preview currently set the old
  $1.99 test price id explicitly, so those Netlify values must be
  updated to the $2.99 test price (or removed to use the fallback)
  before dev checkout works again: checkout now fails closed when
  the session subtotal does not match the advertised price. Live
  mode must set its own price id; the live $1.99 price must be
  replaced with a live $2.99 price before any production flip.

## Configuration (Netlify env, server-side only)

| Variable | Value |
| --- | --- |
| `ACCOUNT_UNLOCK_ENABLED` | `true` turns the server gate on |
| `VITE_ACCOUNT_UNLOCK_ENABLED` | `true` turns the client gate on (build-time) |
| `STRIPE_SECRET_KEY` | test key on preview (restricted `rk_test_...` with Checkout Sessions Write is enough), live key in production later |
| `STRIPE_WEBHOOK_SECRET` | `whsec_...` from the webhook endpoint below |
| `STRIPE_UNLOCK_PRICE_ID` | `price_...` for the $2.99 one-time price (required live) |
| `STRIPE_AUTOMATIC_TAX_ENABLED` | optional; set `true` only after Stripe Tax dashboard setup is verified (head office, product tax code, price `tax_behavior`, active registration where collecting). Unset/false sends no `automatic_tax` and collects no tax |
| `APP_URL` | optional Checkout return-origin override; leave unset on Netlify. The return origin is derived from the request Host when it is a Robits host (`robits.fun`, `dev--robits.netlify.app`, `deploy-preview-*--robits.netlify.app`), so previews return to themselves and a stale `APP_URL` is ignored there. Netlify does not expose `DEPLOY_PRIME_URL` to functions at runtime. |

Webhook endpoint: `https://<deploy>/.netlify/functions/stripe-webhook`
with events `checkout.session.completed`,
`checkout.session.async_payment_succeeded`, `charge.refunded`,
`charge.dispute.created`.

## Rollout order (do not skip)

1. Run migration `0009` against the target database (grandfathers
   existing accounts). Until it runs, the gate fails open and checkout
   returns 503, so a misordered deploy cannot lock existing players.
2. Set Stripe test keys + webhook secret + price on the preview deploy;
   set both gate flags `true` there. Manual-test (checklist below).
3. Before production: live product/price, live keys, live webhook,
   and a short paid-unlock + refund section in terms/privacy. Only then
   set the production gate flags. Production stays ungated until then.

## Manual test checklist (preview, Stripe test mode)

- [x] New account, no pay: arcade + tutorial work; lobby/game routes
      land on `/unlock`; friends/profile customization locked; API
      calls return 403 `account_locked`.
- [x] Stripe test checkout (card `4242 4242 4242 4242`): entitlement
      flips after the webhook, multiplayer unlocks; success redirect
      alone does not unlock before the webhook.
- [ ] Admin invite: Enirrisky issues a batch in Admin Dashboard >
      Invite Links, link auto-applies at register, account unlocks
      free, same code cannot be reused, admin can issue another batch.
- [ ] Non-admin unlocked account: no issue UI on `/unlock`, and
      `issue-invites` returns 403 `admin_only`.
- [ ] Existing (grandfathered) account: fully unlocked.
- [ ] API/WebMCP-created account: locked until paid or code; API token
      cannot call `account-unlock`.
- [ ] Refund the test payment in Stripe: entitlement revoked, arcade
      still free. Dispute in test mode likewise revokes.
- [ ] Gate flags off: everything behaves exactly as before this change.

## PR #163 preview status (2026-12-18)

Migration `0009` has run and grandfathered existing accounts. The
deploy-preview context has both gate flags, the test price id, preview
`APP_URL`, the Stripe test webhook secret, and a secret
deploy-preview-only test `STRIPE_SECRET_KEY` configured; the preview
origin is a Neon Auth trusted domain. Production remains ungated.

Manual browser test passed on the deploy preview on 2026-12-18: a
fresh account started locked to arcade/tutorial with multiplayer,
friends, and customization behind `/unlock`; Stripe test checkout
with the 4242 card completed and the webhook flipped the entitlement
to unlocked (`unlock_source=stripe`), after which lobby/friends
access worked. The throwaway browser test account was deleted from
both the public users table and Neon Auth afterward, leaving the
13 grandfathered accounts, all unlocked, with no locked rows.

Still open before any production enablement: refund/dispute revoke
check in test mode, gate-flags-off regression check, live
product/price/keys/webhook, and the paid-unlock/refund terms and
privacy section. Do not merge or enable the production gate until
those are done and explicitly approved.
