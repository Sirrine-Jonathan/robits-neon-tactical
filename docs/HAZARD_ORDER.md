# Hazard execution order

This is the exact order hazards and related effects resolve in
`src/game/rules.ts` (`executeTurn`). There is no global turn-end hazard
phase. If this document and the code disagree, the code is wrong or this
document is stale; fix one of them in the same PR.

## Turn timeline

1. **Execution opening: lightning reroll, then coin spawners.** Every
   lightning (`SHOCK`) tile rerolls to a fresh open tile (no wall,
   hazard, coin, mine, bullet, or robot) after everyone locks in, so a
   program cannot rely on last turn's lightning positions; the count
   never changes, the new tiles are narrated, and playback reveals
   them before the first move and keeps them active throughout. Deterministic
   fixtures (test boards, the tutorial) opt out. Then due spawners
   spawn a coin, or a
   robot occupying the spawner collects it automatically. A spawner whose
   coin is already waiting rolls its schedule forward instead of respawning
   instantly after collection. Then any robot standing on a coin collects it.
2. **Command rounds (interleaved).** For command slot 1, then slot 2, and so
   on, each robot acts in player order:
   1. **Bullets advance** one tile at the start of the round (before any
      robot's command in that slot). A bullet fired this turn already entered
      its first tile when shot, so it first advances next round.
   2. **The robot's command resolves** (see below). No rotator or
      magnet effect fires between players in the same register:
      landing on a rotator queues its turn, and magnets do not
      sweep yet.
   3. **Conveyors carry** after every robot has run that register
      (see below).
   4. **Register-end hazard phase:** queued rotator turns apply,
      then **magnets sweep** once from the post-register,
      post-conveyor board state (see below), unless someone has
      already reached the coin target. Rotators and magnets
      therefore resolve once per register for everyone at the
      same time: player order cannot put one player's
      same-register move before a hazard effect and another's
      after it.
   5. **Landings resolve:** for each robot in player order, an armed
      mine on its tile triggers first, then a bullet on its tile. This
      covers robots moved onto mines/bullets by conveyors, oil, warps,
      or magnets, and lets a magnet pull a robot off a mine/bullet
      tile before the landing triggers.
3. **Turn end.** No hazards fire. Leftover shock flags clear, landings
   resolve once more, shields expire, and blast move-drain becomes next
   turn's reduced programming limit.

## Inside one command

- **Skip flag:** if the robot is shocked, its command is skipped and the
  flag clears. The register-end hazard phase still runs.
- **Turn / stay:** facing changes or nothing; a coin under the robot is
  collected. Standing on a conveyor, oil, warp, or rotator does **not**
  retrigger it: move-triggered hazards only fire when a robot moves onto
  their tile.
- **Move forward:** if the target is off-board, a wall, or occupied, the
  move fails and nothing else happens. Otherwise the robot moves, collects
  any coin on the landing tile, then **instant hazards** resolve (below),
  then **shock** is checked on the final tile only. Passing through a shock
  tile on a conveyor does not shock; ending the move on one does. A shocked
  robot skips its next command; the flag clears at turn end if unused.
- **Specials** resolve immediately in place: shield up, bullet enters its
  first tile, laser beam, hidden mine placement, blast drain.

## Bullets and pushes

A bullet hit (the bullet enters a robot's tile, or a robot lands on
the bullet's tile) costs the target 1 coin only. Robits are never
pushed by bullets, and a shield blocks the coin loss. The shooter's
own bullet never hits them.

Bullets push other bullets. When a bullet enters a tile occupied by
another bullet, it pushes that bullet one tile in the pushing
bullet's direction; a contiguous chain of bullets ahead shifts
together, resolved front-to-back so each tile vacates before the
bullet behind enters it. Every pushed bullet keeps its own
direction and owner, and still advances in that direction in the
same advance phase, so a sideways push deflects its path instead of
shoving it across the board. The exception is a head-on push,
against the pushed bullet's direction, which cancels its advance
that phase. A wall or the board edge behind
the chain stops the whole chain: no bullet in the chain moves, and
the pushing bullet is spent, as if it had hit the wall itself. A
bullet pushed onto a robot hits that robot for 1 coin only and is
spent (a shield blocks the coin loss; its own owner is never hit;
stacked front bullets landing together resolve only one such hit,
the rest are spent).
If a bullet enters a tile holding both a robot it can hit and
another bullet, the robot hit resolves and the other bullet is not
pushed. Pushes and blocked pushes are narrated with their direction
and chain size.

## Hidden mines

Mines are invisible to everyone except their placer, who always sees
their own marker (hollow while inactive, solid once armed). The
placement moment is shown in live execution; in playback, history,
spectator views, board summaries, tile callouts, analytics, and bot
planning, other robots' mines and placement tiles never appear. An
explosion (or shield block) reveals the tile to everyone. A mine is
inactive while its placer stands on it and arms permanently the
first time the placer leaves, however they leave; after that it
triggers on the next robot to land there, including the placer.
Placing on a tile that already holds a hidden mine fizzles without
revealing it. Server state, execution logs, and history are filtered
per viewer (`src/game/mineVisibility.ts`); bots only ever see their
own mines.

## Conveyors (after each register)

Conveyors do not act during a move. After every robot has run that
register's command, each robot standing on a belt rides exactly one
tile in the belt direction. Landing on another belt waits until the
next register, so a rider can keep riding or program a move off.
Turning belts never rotate facing. Riders move simultaneously: a
rider behind a blocked rider is blocked, swaps/cycles move together,
and a wall, edge, or non-riding robot blocks. Destination oil and warp resolve then; a destination rotator
queues its turn for the register-end hazard phase immediately
after conveyors, and magnets sweep after that, so a belt can
carry a robot into magnet range and be pulled in the same
register. Belts do not chain in the phase.
Generation rejects conveyor cycles and head-on belts. Presentation:
belt tiles scroll only during the conveyor movement phase (every
belt tile, not just occupied ones), riders glide one tile with the
belt instead of snapping, and reduced-motion / hazard-animations-off
stills both.

## Move hazards (oil, warp) and queued rotators

Oil and warp resolve only as part of a move, in a loop over the
robot's current tile. Coins are collected on every tile entered.
Rotator landings (by move, oil slide, or conveyor ride) queue
instead of turning the robot mid-register.

- **Oil slick:** slides the robot one tile in its momentum direction (the
  direction it was travelling, including a conveyor ride), never its
  facing. No momentum means no slide. Blocked targets (wall, edge,
  occupied) stop the slide. Momentum carries through the slide, so
  consecutive slicks keep sliding the robot the same way.
- **Warp:** board warps are generated in even matched pairs (same color
  and label/symbol); teleports the robot to the other warp in its pair
  when unoccupied, and **ends instant-hazard resolution for that move**:
  hazards on the destination tile do not fire until the robot later
  moves onto them. Momentum clears.
- **Rotators:** landing on one queues a 90-degree turn, applied
  in the register-end hazard phase after conveyors and before
  magnets. Facing does not change during the register, so a
  Double Forward through a rotator keeps stepping the same way,
  and same-register laser/blast/shoot commands read the
  pre-rotation facing and position for every player. Standing
  on a rotator and turning or staying does not retrigger it;
  arriving by magnet pull or warp does not trigger it. Queued
  turns do not change momentum.

The loop is capped at twice the grid size as a backstop.

## Magnets

Magnets sweep once per register, in the register-end hazard
phase after every player has executed that register, conveyors
have carried, and queued rotator turns have applied. The sweep
reads the post-register board state and acts on **all** robots.
There is no sweep between players in a register, at execution
opening, or at turn end.

- **Range:** a magnet pulls any robot on one of its 8 adjacent tiles
  (diagonals included) onto the magnet tile. A robot already on the magnet
  tile is not pulled by that magnet, but a neighboring magnet can pull it
  off.
- **Sweep order:** magnets act in a fixed order: topmost row first, then
  leftmost column. For each magnet, robots are scanned in board
  order (topmost row first, then leftmost column), never player
  order, so swapping who moves first cannot change who a
  contested magnet pulls.
  The order magnets happen to sit in the hazards array does not matter.
- **Shared adjacent tiles:** if two magnets can both reach the same robot,
  the first magnet in sweep order (topmost, then leftmost) wins. If that
  magnet's tile is occupied or walled, or walls seal both sides of a
  diagonal corner, the pull is blocked and does not count; the next
  magnet that can reach the robot may still pull it in the same sweep.
  One wall beside a diagonal still lets the pull slide around the
  open side. Blocked and already-pulled cases are narrated once with
  the magnet's coordinates and whether the pull was used up.
- **One pull per robot per turn:** once pulled, a robot cannot be pulled
  again until next turn, so adjacent magnets never chain-pull a robot
  across the board, and a pulled robot can move away on its next command
  without being stuck again that turn. A blocked pull (occupied or walled
  magnet tile) does not consume the robot's one pull.
- **Multiple robots, one magnet:** the first robot in board order
  (topmost, then leftmost) gets the tile; the rest are blocked
  while it is occupied, without consuming their pull, so they
  can be pulled by a later register's sweep if the tile frees up.
- **After a pull:** the robot collects any coin on the magnet tile, and
  mine/bullet landings resolve after the sweep. Lightning co-located
  on the magnet tile does shock the pulled robot. A magnet pull does
  not trigger conveyor, oil, warp, or rotator effects co-located on
  the magnet tile. Shields do not block magnet pulls.

## Generation guarantees

- Conveyor chains are 5-8 belts, often turning, never head-on, never
  cyclic, and every belt's exit tile is in bounds and not a wall. A chain
  exit may land on another hazard (spawner, magnet, shock, warp, oil,
  rotator), which then interacts per the order above.
- Magnets never generate within Chebyshev distance 1 of each other
  (no orthogonal or diagonal neighbours), and placement spreads them
  maximin across the board; a repair pass relocates, swaps, or drops
  a magnet rather than return a board that breaks the spacing. Two
  magnets two tiles apart can still share an adjacent tile, and the
  sweep order above decides those cases deterministically.
- Coin spawners are placed spread and fair (maximin distance between
  spawners, at least two tiles from any start when the board allows),
  most start preloaded with a coin (about 85-90%, at least one
  counting down when there are four or more, with the empty ones
  spread out), and schedules are staggered across each reload window
  so due turns do not bunch up. Spawner count and the 3-7 turn reload
  intervals are unchanged.

## Edge-case audit

Every interaction below is covered by a regression test, a generation
guarantee, or an explicit rule in this document. "Narrated" means the
resolution log/playback snapshot names the cause instead of silently
doing nothing.

| Case | Behavior | Guard |
| --- | --- | --- |
| Conveyor cycle | Generation rejects it; riders move one tile per register, so no orbit within a phase | Generation check + register-phase tests |
| Head-on belts | Generation never places them; saved boards hold the robot with friction, narrated, and it can turn/move off sideways | Generation check + test |
| Conveyor into wall / edge / robot | Robot stays on the belt, cause narrated | Test |
| Same-direction belt ahead | Robot moves two tiles, collecting coins passed through; co-located hazards on the passed-through tile do not fire | Test |
| Turning belt ahead | Robot moves onto it, then that belt applies | Test |
| Oil with no momentum | No slide, narrated | Code + docs |
| Oil into wall / edge / robot | Slide stops, cause narrated | Test |
| Conveyor into oil | Belt sets momentum; oil slides the same way | Test |
| Oil into conveyor | Slide lands on belt; belt rides after that register | Register phase |
| Rotator then oil | Facing turns; oil still uses travel momentum, not facing | Test |
| Warp destination hazards | Do not fire until the robot moves onto them; shock on the destination still applies | Test |
| Warp with every destination occupied | No teleport, narrated | Test |
| Shock passed through on a belt | No shock; only the final tile counts | Order rule |
| Shock, then magnet pulls robot off | Skip flag stays; next command is skipped | Order rule |
| Magnet shared adjacent tile | Topmost, then leftmost magnet wins; blocked winner lets the next magnet pull | Test |
| Adjacent magnets | Never chain-pull; one pull per robot per turn; later magnets narrate the immunity once | Test |
| Magnet diagonal sealed corner | Both orthogonal side tiles walled blocks the pull without consuming it; one wall does not | Test |
| Magnet pull onto lightning | Shock applies and skips the next command | Test |
| Several robots, one magnet | Board order (topmost, then leftmost) gets the tile, never player order; others blocked without consuming their pull, narrated once per robot per turn | Test |
| Magnet pulls robot onto mine/bullet | Landing resolves after the sweep and triggers | Order rule |
| Conveyor/oil/warp lands robot on mine/bullet, magnet then pulls it off | Mine/bullet does not trigger; landings check final positions after magnets | Order rule |
| Robot moves onto its own bullet | Never triggers | Existing tests |
| Robot returns to its own armed mine | Triggers like anyone else | Test |
| Mine while placer still stands on it | Inactive for everyone; arms when placer leaves | Test |
| Mine placed on spawner or existing mine | Fizzles, narrated; a hidden mine there is never revealed | Test |
| Bullet hits robot | Coin loss only; robot never moves | Test |
| Bullet push chain | Whole contiguous bullet chain shifts one tile front-to-back, each bullet keeps its direction | Test |
| Bullet push into wall/edge | Chain does not move, pushing bullet is spent, cause narrated | Test |
| Bullet pushed onto robot | Coin loss only, pushed bullet spent, robot does not move | Test |
| Shield vs bullet | Blocks the coin loss | Test |
| Lightning reroll | Open, unoccupied, distinct tiles after lock-in; revealed before first playback move and active throughout; count preserved | Test |
| Spawner spread/preload/stagger | Maximin spread, fair start distance, ~85-90% preloaded, staggered due turns, count/intervals unchanged | Property tests |
| Shield vs bullet/laser/blast/mine | Blocks exactly one hit, then drops; expires at turn end | Existing tests |
| Laser card line | Beam straight ahead until a wall stops it; robits before the wall lose 1 coin | Test |
| Bullet into wall/edge | Bullet is spent, narrated | Existing tests |
| Two robots swapping tiles | Impossible: moves are sequential and occupied targets fail, narrated | Test |
| Move into wall/edge/robot | Move fails, cause narrated | Test |
| Spawner occupied at execution opening | Occupant auto-collects; schedule waits for the tile to clear | Existing tests |
| Spawner/start enclosed by walls | Generation removes border walls until every start and spawner is reachable | Generation repair + property test |
| Coin under a robot after any effect | Collected on entry; occupied coins also collect at opening and on turn/stay | Existing tests |
| Standing on a move hazard and turning/staying | Does not retrigger; only landing on the tile queues/fires it | Docs |
| Rotator/magnet vs same-register moves | Both resolve once per register after every player executes it (conveyors, then queued rotations, then magnet sweep, then landings); swapping player order does not change any player's outcome | Test |
| Co-located hazards (saved/custom boards) | All apply in hazards-array order within the iteration, then the destination tile evaluates | Test |
| Removed legacy hazards on saved boards | Dropped at turn start, inert | Existing tests |

Known deliberate choices, not bugs: blast ignores walls and the laser card stops at walls;
magnet rescue can pull a robot off a mine/bullet tile before landings
resolve; a head-on belt pair on a saved board holds a robot until it
moves off sideways; bullets never push robots;
lightning positions shown during programming are last turn's and
reroll after lock-in (hidden entirely while programming turn 1,
when they carry no information). The final moves replay before a winner is
declared, even with auto-skip on; manual Skip can end that replay.
