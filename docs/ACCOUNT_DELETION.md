# Account deletion

Self-service, in Profile > Settings > Danger Zone. The user types
their exact callsign to confirm; the server re-checks it against the
signed-in account (`POST /.netlify/functions/delete-account`,
session auth only, API tokens denied). There is no way to target
another account: the user id comes from the verified token.

## What is deleted

- Neon Auth sign-in rows (user, sessions, accounts, verification),
  so the same login cannot resurrect a fresh profile.
- The public profile row (callsign, email, customization, unlock
  entitlement).
- Friendships (both directions), blocks (both directions),
  notifications, presence, API
  tokens, webhooks, push subscriptions/preferences, email-change
  requests, defect reports, feedback.
- Invite codes the account issued; a code it redeemed keeps its
  record with the redeemer link removed.
- Singleplayer games, and waiting games where the user was host
  alone.

## What is anonymized instead

Other players' history is preserved. In active/finished games the
robot stays, renamed "Deleted player", with no account link; the
callsign is scrubbed from stored execution logs and from other
players' notifications. Waiting games drop the player and transfer
host to the next player. An active game left behind auto-STAYs the
anonymized robot at each turn deadline, like any absent player.

## Unlock and refunds

Deleting does not transfer the one-time $1.99 unlock to a new
account and does not refund it automatically. Stripe retains its
own payment records for tax/accounting; a refund, if granted,
revokes the unlock as usual.

All writes run in one `db.batch()` (one server-side transaction on
Neon HTTP), so a failure leaves the account intact.
