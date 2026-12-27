# Optional 3D Board: Exploration and Phased Plan

Status: exploration only. Branch `feature/board-3d-optional`, branched off
`dev` at 7fb927b (2026-12-26). Nothing in this document is implemented yet,
and no phase starts without Jonathan's manual check and go-ahead on the
previous one. This is deliberately a slow, gradual feature with many
feedback iterations, not a rewrite.

## Goals

- Offer an optional 3D presentation of the same board: tilted/isometric
  tiles with height, robits as small 3D-ish pieces, hazards and coins with
  depth, so the game can look richer on capable devices.
- Keep it strictly optional and per-device: a view preference like the
  theme picker, remembered locally, never forced on anyone.
- Reuse the exact game state and rules. 3D is a renderer choice only; it
  must never become a second source of truth for what is on the board.
- Arrive there in small, separately reviewable slices, each shown to
  Jonathan (real screenshots / a playable dev build) before the next slice
  is built.

## Non-goals

- No change to game rules, networking, matchmaking, bots, cards, or
  scoring. No server work.
- No replacement of the 2D board. 2D stays the default and the fallback
  forever (see Accessibility invariants).
- No new art pipeline or external 3D asset dependency in early phases.
  Procedural shapes and theme colors first; authored models only if a
  later phase proves worth it and Jonathan approves the asset cost.
- No camera freedom that can hide game information (free orbit that lets
  walls occlude robits is out unless occlusion handling is proven).
- No performance regression for players who never turn 3D on: the 3D code
  must be lazy-loaded so the default bundle and load time do not grow.

## Current architecture touchpoints (as of dev 7fb927b)

- `src/components/game/GameBoard.tsx` (about 1,230 lines) holds both
  layers:
  - `BoardGrid` is the one board renderer. Live play, turn playback, and
    completed-match playback all draw through it, specifically so bots,
    hazards, walls, spawners, bullets, mines, effects, colors, and facing
    can never drift into a lookalike approximation. Any 3D view must
    preserve that property: one state-to-visual mapping, two projections.
  - `GameBoard` wraps `BoardGrid` in `react-zoom-pan-pinch`
    (`TransformWrapper`/`TransformComponent`, min scale 0.5, max 4) and
    owns fit logic: `fillHeightScale` (default Polytopia-style
    fill-height), `wholeBoardScale` ("Show whole board"),
    `DEFAULT_BOARD_SCALE = 0.9`, off-screen recenter after
    `BOARD_OFFSCREEN_RECENTER_DELAY_MS` (5s), and the `lg:`-only draggable
    board toolbar.
  - Board sizing today: `BoardGrid` defaults to
    `w-[min(100%,72dvh)]`, `supports-[width:1cqw]:w-[min(100cqh,1100px)]`,
    `max-w-[1100px]`, `aspect-square`, inside a
    `[container-type:size]` transform wrapper.
  - Visibility rules live in the renderer and must be shared, not copied:
    only the viewer's own mines render (spectators see none), and system
    shocks are hidden during turn-1 programming/waiting because they
    reroll after lock-in.
  - `SpecialEffectOverlay` in the same file draws effects (laser, blast,
    magnet pull, etc.) positioned by percentage of grid size, using
    `robotVisualDegrees` for facing interpolation.
- `src/components/game/BoardTile.tsx` (about 416 lines) renders one tile:
  `role="gridcell"`, roving `tabIndex`, `aria-label` from `describeTile`,
  tile-detail callout paging, hazard/mine/bullet/bot-speech visuals.
- `src/components/BattleArena.tsx` (about 1,282 lines) is the fullscreen
  shell: floating `ActiveProgramBar` registers on top, the board filling
  the viewport, lower-sheet panels (Menu/Players/Program/Cards) capped at
  `max-h-[72dvh]`, and the four circle buttons. It passes
  `programPanelOpen` down so the board refits above an open sheet, and
  `centerRequest` so tapping a player recenters the board on them.
- Playback and challenge surfaces reuse the renderer:
  `src/components/GamePlayback.tsx` and `src/components/ChallengePage.tsx`
  both render `BoardGrid` directly.
- Themes: `src/theme.ts` defines 8 themes (`neon`, `forge`, `void`,
  `verdant`, `daylight`, `blueprint`, `solar`, `verdant-light`), persisted
  under `robits_theme`, applied as CSS custom properties
  (`--theme-tile-bg`, `--theme-tile-border`, `--theme-glow-primary`, ...)
  defined in `src/index.css`. A 3D view must read the same variables so
  all 8 themes work without per-theme 3D art.
- Board constants: 12x12 grid (`GRID_SIZE = 12` in
  `src/game/constants.ts`; tutorial board is 6x6). Robot appearance comes
  from `src/profile/RobotPiece.tsx` (shape/pattern/color per player).
- Motion: `src/index.css` already honors `prefers-reduced-motion` in
  several places; hazard/effect animations are CSS keyframes.
- Stack: React 19, Vite 6, Tailwind 4. There is currently no 3D library
  in `package.json` (no three.js / react-three-fiber). Adding one is a
  decision for Phase 2, not a given: a CSS-transform isometric board may
  get most of the look with zero new dependencies.

## Accessibility invariants (hard requirements, every phase)

- 2D remains the default view and the permanent fallback. 3D is opt-in
  per device, one tap to turn off, and turning it off restores the exact
  current experience.
- Screen-reader parity is unchanged in both views: the `role="grid"` /
  `role="gridcell"` structure with roving tabindex, arrow-key tile
  navigation, `describeTile` labels, `src/components/BoardSummary.tsx`
  (full structured text board state), and the polite live regions in
  `BattleArena` (turn results, phase, own position/facing/coins) must all
  keep working identically. If a 3D canvas is used, it is
  `aria-hidden` decoration over the same accessible grid, never the only
  representation.
- Blind playability must not depend on the view setting: a player who
  never sees the board gets the same information and the same controls in
  3D mode as in 2D mode.
- `prefers-reduced-motion` disables camera moves, tile lift animations,
  and piece transitions in 3D, same as it does for 2D effects today.
- No information conveyed by height/depth alone: anything 3D shows with
  elevation (walls, hazards) must also be readable from color, icon, or
  label, as it is in 2D today.
- Tile tap targets and the tile-detail callout keep working; a tap in 3D
  selects the same tile a tap in 2D would, with no dead zones from
  perspective.
- Tutorial (`src/components/TutorialOverlay.tsx`) stays on the 2D board
  until a late phase explicitly re-checks it in 3D with Jonathan.

## Performance budget

- Default (2D) path: zero added bytes in the initial bundle. 3D code and
  any 3D library load lazily, only when a player first enables 3D.
- 3D enabled: aim for a steady 60 fps during playback on a mid-range
  phone and on Jonathan's desktop; no frame drops that make execution
  playback harder to follow than 2D.
- Cap pixel ratio (for example at 2) and pause rendering when the tab is
  hidden, a sheet covers the board, or nothing is animating.
- Measure before merging each phase: bundle delta (lazy chunk size),
  frame time during a full execution replay, and memory on a phone.
  Report the numbers with the screenshots; do not merge on vibes.
- Automatic fallback: if WebGL is unavailable or context creation fails,
  silently stay on 2D and remember that choice for the device.

## Phased steps (each ends with a manual check gate)

Phase 0: This plan. Gate: Jonathan reads it, answers the open questions
below, picks the first prototype direction.

Phase 1: Static look prototype, no gameplay wiring. A throwaway route or
story-style page rendering a fixed sample `BattleState` (reuse a test
scenario from `src/game/testScenarios.ts`) two ways side by side:
(a) CSS-transform isometric tilt of the existing `BoardGrid`, and
(b) if needed, a minimal canvas/WebGL scene with procedural boxes.
Gate: Jonathan compares screenshots at phone and desktop sizes, picks a
direction or kills the feature here. No merge to `dev` without his pick.

Phase 2: Renderer seam. Extract the shared state-to-visual decisions
(visible mines, hidden turn-1 shocks, per-tile contents, facing degrees)
out of `BoardGrid` into a small shared module both renderers consume, with
tests proving 2D output is unchanged. Decide the 3D tech (CSS vs.
three.js vs. raw WebGL) and record bundle cost. Gate: 2D regression pass
(unit tests plus Jonathan's manual dev pass) before any 3D pixels ship.

Phase 3: Read-only 3D board behind a per-device opt-in toggle (next to
the theme picker in the Menu sheet). Live play and playback render in 3D;
tile taps, zoom/pan, whole-board fit, sheet refit, and player-tap
recenter all still work; accessible grid and summaries unchanged.
Gate: Jonathan plays full arcade and multiplayer games in 3D on phone and
desktop, checks every theme, and lists what reads badly.

Phase 4: Readability and feel iterations, one change per round: wall and
hazard height, coin visibility, facing readability, effect overlays
(laser/blast/magnet) in 3D, bot speech bubbles, tile callout anchoring.
Gate after each round: screenshot comparison and a short play session;
stop when Jonathan says it reads as clearly as 2D.

Phase 5: Polish and hardening: reduced-motion behavior, WebGL failure
fallback, performance pass against the budget above, tutorial decision,
challenge/playback surfaces, PWA/offline check. Gate: accessibility pass
(screen reader run through a full game in 3D mode) and performance
numbers reviewed with Jonathan.

Phase 6: Gradual exposure decision. Options range from "keep it a quiet
per-device toggle" to "mention it in the changelog". No default flip
without explicit approval. Gate: Jonathan decides; 2D default stays
unless he says otherwise.

## First small prototype slice proposal

Phase 1 only, CSS-first: a single non-linked prototype page (dev build
only) that renders one fixed test-scenario board with the existing
`BoardGrid` inside a perspective wrapper (`rotateX` tilt, slight
`rotateZ` for isometric feel), plus raised tile shadows via CSS, shown
next to the flat board at phone and desktop widths. No new dependency, no
gameplay changes, deletable in one commit. Deliverable is screenshots and
a short note on what breaks (tap targets under transform, callout
anchoring, text legibility, pan/zoom interaction) so Jonathan can judge
whether CSS 3D is enough or a real 3D renderer is worth its bundle cost.

## Open questions for Jonathan

1. Look target: gentle tilt of the current board, full isometric with
   raised tiles, or a more game-like 3D scene with modeled robits? Any
   reference games whose board feel you want to aim at (or avoid)?
2. Camera: fixed angle only, or may players rotate/tilt within safe
   limits? Should the angle differ on phone vs. desktop?
3. Where should the toggle live: Menu sheet next to Theme, board toolbar,
   or both? Per-device only, or saved to the account later?
4. Is a new dependency (three.js, roughly 150 KB gzipped before tree
   shaking) acceptable if CSS 3D cannot hit the look, given it would be
   lazy-loaded only for players who enable 3D?
5. Should playback/challenge boards follow the same view setting, or stay
   2D for maximum readability?
6. Any themes where 3D must not ship until it looks right (for example
   the light themes: `daylight`, `solar`, `verdant-light`)?
7. Success bar: what would make you say the 3D board is ready to mention
   publicly, versus keeping it a quiet opt-in indefinitely?
