# Classic mode

Classic is a secret programmed-movement robot race for a select few
players. It changes the game entirely: no coins, no specials. You
race three bots across an original factory floor, registering
numbered checkpoints in order.

## Who can play

Server-enforced allowlist. Default: Enirrisky, Mica Botworks, and
Douglas Botworks. To change the list, set the `CLASSIC_ALLOWLIST`
environment variable in Netlify to comma-separated exact Robits
usernames; when set it replaces the default list. Non-allowlisted
players never see Classic in the UI, the `classic-access` function
only answers allowed or not, and `create-game` rejects Classic
multiplayer requests (Classic is arcade-only in this version).

## How a round works

1. You are dealt 9 program cards minus your damage. Secretly place
   five cards into registers 1 to 5. Damage of 5 or more locks the
   last registers to the cards already in them.
2. Registers execute one at a time. Inside a register, higher card
   priority runs first. Cards: Move 1, Move 2, Move 3, Back Up,
   Turn Left, Turn Right, U-Turn. Moving into another robot pushes
   it, and chains push together. Walls and laser emitters block.
3. After each register the floor acts in this order: express
   conveyors, all conveyors, pushers (only on their printed
   registers), gears, then board lasers and robot forward lasers.
   Walls block beams; the first robot in line takes 1 damage.
4. Ending a register on your next checkpoint registers it and moves
   your archive there. Ending on a repair tile heals 1 damage once
   per round and moves your archive there.
5. Ten damage, a pit, or leaving the floor destroys your robot. You
   have 3 lives and respawn at your archive next round with 2
   damage. Powering down for a round clears all damage. First to
   register the final checkpoint wins; last robot standing also
   wins.

The shipped course is Foundry Loop (12 by 12, three checkpoints).
Bots program from their own hand and the public board only; they
never see your hand or program. Upgrades and multiplayer Classic
are deferred.

## Code map

- `src/game/classic/engine.ts`: pure rules engine and course.
- `src/game/classic/bot.ts`: secret-blind beam-search programmer.
- `src/game/classic/access.ts`: allowlist and payload detection.
- `src/components/classic/ClassicGame.tsx`: screen, programming UI,
  playback with step narration, text board summary.
- `netlify/functions/classic-access.ts`: server access check.
- Board rendering reuses `BoardGrid` with Classic hazard tile types.
