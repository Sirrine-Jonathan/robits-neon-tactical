# Game viewer presence

Authenticated game participants renew a shared per-user/game presence lease while
a mounted game room is visible. The heartbeat runs immediately and every 30 seconds;
hidden tabs skip renewals, visibility return renews immediately, and unmount removes
its timer/listener. A hidden/closed tab does not delete shared presence used by
another visible tab. The lease naturally expires after five minutes.

The endpoint validates a positive safe-integer game ID, verifies participation using
the authenticated user, and uses a single ON CONFLICT(user_id,game_id) DO UPDATE
write. Request timestamps or user identities are ignored. Failed heartbeats do not
stop gameplay. No background renewals or notification permissions are requested.

After a successful turn execution, submit-moves suppresses its turn notification
for other human participants whose lease in this game is newer than five minutes.
The submitting user and bots are excluded. Hiding or leaving can suppress reminders
until the last shared lease expires; this is expected. A lease is approximate UI
presence, not proof someone is reading a particular state or delivery confirmation.

## Rollout and limits

This is a candidate replacement for the presence portion of historical PR19. Existing
main already defines JOIN MATCH's handler; unrelated cosmetic changes are excluded.
Apply the 0001 robot appearance and 0002 game presence migrations in ledger order before
code deployment, after reconciling the actual target ledger/schema via approved
access. No live migration was run. The 0002 snapshot retains the 0001 appearance columns
and unrelated baseline columns; no DROP operations are introduced.

Offline endpoint/SQL-contract, notification integration and jsdom lifecycle checks
are distinct from real PostgreSQL concurrency, native browser visibility behavior,
production deployment and delivered notifications. Those require runtime acceptance.

## Deadline behavior

The 24-hour deadline applies to multiplayer only. After that deadline, submission
requests execute the previously persisted programs; a late program is forfeited,
not inserted. Empty expired multiplayer turns still apply end-of-turn rules.
Execution resets lastTurnAt, so repeated immediate polls do not repeatedly expire.
Singleplayer has no waiting opponent and no deadline: a returning player's program
must be stored normally, and polling must not advance an idle arcade game.
Presence filtering applies only after the executor confirms success, including
expired multiplayer turns. A losing concurrent worker sends no reminders.
