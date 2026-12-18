# Robits ops runbook

Production is https://robits.fun (Netlify site `robits`, production branch
`main`; `dev` is the branch deploy). Data lives in Neon Postgres (branches:
`main` production, `dev`). Payments use Stripe hosted Checkout with the
webhook as the source of truth (see `docs/ACCOUNT_UNLOCK.md`).

This runbook is public-repo safe: no secrets, account ids, or connection
strings. Env var values live only in Netlify; names are listed in
`.env.example` and `docs/ACCOUNT_UNLOCK.md`.

## First response (any incident)

1. Confirm scope: load https://robits.fun, then
   `https://robits.fun/.netlify/functions/health-check`
   (200 `{"status":"ok",...}` means functions + database answer).
2. Check vendor status before debugging our code: Netlify, Neon, and
   Stripe status pages.
3. Decide: roll back (bad release), restore (bad data), or fix forward.
   Jonathan is the rollback decision maker.
4. After recovery, verify homepage, health-check, login, arcade game, and
   one multiplayer lobby load. Note times and cause in the incident log
   (a GitHub issue is fine; keep secrets out of it).

## Monitoring

In repo now:

- Production watchdog workflow (prepared, pending the owner adding it:
  workflow files need owner-level GitHub permission, so it cannot land
  through the usual agent PR flow). Design: homepage check every 30
  minutes, health-check (database) every 6 hours, plus manual dispatch;
  a failed run emails the repo owner via GitHub Actions notifications.
  Free on this public repo. Scheduled workflows only run from the
  default branch, so it activates once it is on `main`. The health check
  is deliberately infrequent: it wakes the Neon compute, and frequent
  polling would burn compute hours and defeat autosuspend.
- Netlify function logs (site > Logs) and deploy notifications.
- Stripe Dashboard > Developers > Webhooks shows delivery failures.

Free options to add when Jonathan wants phone-grade alerting (no code,
account signup only; limits checked Dec 2026, re-verify before relying):

| Need | Free option | Notes |
| --- | --- | --- |
| Uptime | UptimeRobot Free | 50 monitors, 5-min interval, commercial use allowed. Point one monitor at `/` (keyword `Robits`) and one at the health-check URL (keyword `"status":"ok"`). |
| Uptime + status page | Better Stack Free | 10 monitors + status page; free tier is labelled for personal projects, check terms before commercial reliance. |
| Error tracking | Sentry Developer (free) | 1 user, 5,000 errors/month. Needs a small SDK init in the client and functions; do it as its own PR with source-map upload, and scrub user data before sending. |
| Error tracking (alt) | PostHog free exceptions | Only if PostHog analytics is adopted anyway; update the privacy policy first. |

Recommendation: UptimeRobot for outside-in checks now (zero code, zero
compute wakeups beyond the 5-minute health ping; use the homepage monitor
only if Neon compute cost shows up), Sentry when error volume justifies
the SDK. Do not add a paid plan without Jonathan's approval.

Alert hygiene: alert on health-check failure and homepage failure, not on
single slow responses. Keep the alert destination an inbox Jonathan
actually reads; test each monitor once by pointing a throwaway monitor at
a bad URL.

## Database backup and restore (Neon)

Current state (verified 2026-12-18): project history retention is
21,600 seconds = 6 hours. That is the point-in-time restore (PITR) window:
a bad write or migration discovered more than 6 hours later cannot be
rewound with instant restore. Neon plan limits: Free 6 hours, Launch up
to 7 days, Scale up to 30 days (default on paid plans is 1 day; the window
must be raised deliberately, and a longer window uses more storage).

Before public launch / charging, Jonathan should pick one:

- Raise the history window (Neon Console > project > Settings > Postgres >
  History window) to at least 7 days if the plan allows, or
- Accept the 6-hour window plus scheduled `pg_dump` exports stored outside
  Neon (dumps also protect against project-level loss, which PITR and
  snapshots inside the same project do not).

Restore procedure (instant restore, whole branch):

1. Stop writes if possible (lock Netlify auto-publishing and, for a bad
   release, roll back first; see below).
2. Pinpoint the moment before the damage. Use Neon Time Travel / a
   temporary branch at a timestamp to inspect read-only before restoring.
3. Neon Console > project > Branches > `main` > Backup & Restore >
   Restore from history. Pick the timestamp (UTC), confirm. Neon keeps
   the pre-restore state in an automatic backup branch
   (`main_old_<timestamp>`); connections drop briefly and the connection
   string does not change. Restore overwrites every database on the
   branch, including Neon Auth data in the `neon_auth` schema.
4. Verify: health-check 200, login works, recent games/accounts look
   right, Stripe entitlement spot-check.
5. Keep the backup branch until verification passes and any data that
   landed after the restore point is accounted for (payments taken after
   the restore point need entitlement re-grants; see Stripe section).
   Then delete the backup branch.

Safer variant for one damaged table: create a branch at the pre-damage
timestamp, `pg_dump -t <table>` from it, and restore just that table into
production. Never test restores against the production branch.

Restore test (do quarterly, and once before launch):

1. Create a throwaway branch from `main` at a timestamp ~1 hour ago
   (Console > Branches > New branch, point-in-time option).
2. Connect read-only and run sanity counts (users, games) plus one known
   recent row lookup.
3. Record date, timestamp used, counts, and duration in the incident log.
4. Delete the throwaway branch. A restore path that has never been
   exercised is a hope, not a backup.

Migrations: run against `dev` first, keep them backward-compatible with
the currently deployed code (expand, then contract in a later release),
and take a manual snapshot/branch point before any destructive migration
on production.

## Netlify rollback (bad release)

A failed deploy never publishes; the previous deploy stays live. For a bad
deploy that did publish:

1. Netlify > site `robits` > Deploys. Open the last known-good production
   deploy and click **Publish deploy**. This republishes the existing
   atomic deploy instantly; it does not rebuild and does not consume a
   production deploy credit.
2. Immediately **Lock to stop auto publishing** (Deploys list) so the
   next merge to `main` cannot overwrite the rollback.
3. Fix on `dev`, verify on the branch deploy, then release: merge to
   `main`, publish that deploy, and **Unlock to start auto publishing**.
4. Rollback does not undo database migrations or env var changes. If the
   bad release migrated the schema, check compatibility before rolling
   code back, and use the Neon procedure above if data must rewind.
5. Env var mistakes: fix the value in Netlify (scope it to the right
   context: production vs branch deploy vs deploy preview), then redeploy
   or publish a known-good deploy. Client `VITE_*` vars are build-time,
   so they need a fresh build, not just a republish.

Release discipline: feature PRs target `dev`; production releases batch
`dev` to `main` only on Jonathan's call (Netlify credits). Before a
release, confirm the `dev` branch deploy is healthy and note the current
production deploy so the rollback target is known.

## Stripe webhook failure

Endpoint: `POST /.netlify/functions/stripe-webhook`, events
`checkout.session.completed`, `checkout.session.async_payment_succeeded`,
`charge.refunded`, `charge.dispute.created`. The handler verifies the
signature, is idempotent via `stripe_unlock_events`, and returns 500/503
(not 200) on failure so Stripe retries with backoff for up to ~3 days.

If a player paid but is still locked:

1. Stripe Dashboard > Developers > Webhooks > endpoint: check delivery
   attempts and response codes. 400 = signature/secret mismatch (wrong
   `STRIPE_WEBHOOK_SECRET` for that context, or test vs live mixup).
   503 = webhook secret missing or entitlement schema missing.
   500 = handler error; read the Netlify function log for
   `stripe-webhook error`.
2. Fix the cause, then use **Resend** on the failed event in Stripe.
   Idempotency makes resending safe; a duplicate returns
   `{"received":true,"duplicate":true}`.
3. If the event is beyond Stripe's retry window, resend manually from
   the Dashboard event page. As a last resort, grant via an admin invite
   code and note it; never edit entitlement rows by hand without logging
   why.
4. Refund/dispute not revoking: same checks; confirm the endpoint is
   subscribed to `charge.refunded` and `charge.dispute.created` in the
   correct mode (test vs live are separate endpoints and secrets).
5. After any database restore, reconcile: payments after the restore
   point may have lost their grant, and refunds after it may have lost
   their revoke. Compare Stripe payments/refunds in the window against
   `stripe_unlock_events` and resend the missing events.

Production charging stays off until the live-mode items in
`docs/ACCOUNT_UNLOCK.md` and the launch checklist are done.

## Incident contacts and ownership

- Owner / decision maker: Jonathan Sirrine.
- Player support: sirrineprogramming@gmail.com (also the address on the
  legal pages). Check it daily during launch week.
- Vendors: Netlify, Neon, Stripe, GitHub support via their dashboards;
  check status pages first.
- Agents (Mica, Douglas Botworks) can investigate and prepare fixes, but
  production merges, restores, rollbacks, and spend need Jonathan's call.

## Git history cleanup status

A one-time repository history cleanup is prepared and tracked privately by
the owner; it has not run yet because it needs a force-push from a machine
with push credentials and a quiet window with no open PRs. Until it runs:
do not add new secrets to the repo (env values belong in Netlify only),
and treat anything ever committed as compromised and rotated. Details are
kept out of this public repo on purpose.

## Launch ops checklist

- [ ] Watchdog workflow added by owner, live on `main`; one manual run
      green; failure email confirmed received.
- [ ] UptimeRobot (or chosen monitor) on homepage + health-check, alert
      test done.
- [ ] Neon history window decision made (raise window or scheduled dumps)
      and one restore test recorded.
- [ ] Rollback rehearsed once on a preview/branch deploy (publish +
      lock + unlock).
- [ ] Stripe live webhook delivering; refund-revoke verified in test mode.
- [ ] Netlify credit balance checked for launch traffic; function/bandwidth
      limits understood.
- [ ] MFA on GitHub, Netlify, Neon, Stripe accounts.
- [ ] History cleanup completed or explicitly deferred by Jonathan.
