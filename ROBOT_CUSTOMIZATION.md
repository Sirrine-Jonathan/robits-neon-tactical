# Saved robot appearance

Profile Save validates color, chassis, and symbol against the same allowlists used
by the controls. The server authenticates the user and ignores extra payload fields.
Saved settings apply when creating or joining a multiplayer match, starting a new
arcade game, or resetting arcade. Existing games keep their stored appearance;
changing a profile never rewrites an in-progress match. Bots retain their defaults.
Arena, profile preview, scoreboard symbols, and new execution snapshots use the
stored appearance. Legacy robots without shape/symbol retain their silhouette and
name-derived symbol. Explicit symbols take precedence over Greek bot-name symbols.

## Deployment prerequisite

This branch is a candidate for review, not a deployed feature. Apply the additive
`drizzle/0001_robot_appearance.sql` migration before deploying code which selects
users or the new profile fields. It adds three NOT NULL varchar(50) columns with
cyan/default/default backfill defaults. No live migration has been run here.

First inspect the target migration ledger and actual columns through the approved
database interface. Some environments used schema push; do not blindly replay an
initial migration or apply this delta when these columns already exist. Reconcile
ledger/schema using the normal deployment process. Retain all existing data.
The new snapshot intentionally retains baseline `notifications.is_read`, which is
already absent from current source schema. This feature's migration does not drop
that unrelated legacy column; do not accept an automatically generated DROP.

Offline tests mock database/auth interfaces and exercise real handlers, rendering
in jsdom, identity, and replay. They do not establish real database concurrency,
migration application, native browser rendering or deployed account behavior.
Use the preview and authenticated production acceptance checks after rollout.

Review follow-through: multiplayer creation clamps grid size to even 4–20,
coin target to 1–50 and player capacity to 2–10, with finite defaults for invalid
input. Profile requests encode usernames and compare UUIDs as strings. Creation,
arcade initialization and reset return generic errors to callers. Reset cleanup
uses one Neon HTTP transactional batch, preserving defect reports while unlinking
their optional game context. Replacement creation follows that cleanup separately;
this does not establish atomic reset-and-replacement or concurrent-reset safety.
