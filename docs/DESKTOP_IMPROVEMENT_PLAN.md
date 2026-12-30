# Desktop Improvement: Audit and Options Plan

Status: implemented slice on branch `feature/desktop-improvement`,
awaiting Jonathan's manual check before merge to `dev`. The audit and
options A-E below are the original exploration (2026-12-26); Jonathan
then picked from separate Figma mockups (A/B/C, which do not match the
option letters below) and chose **Figma B, "Tabbed Rail"**
(2026-12-30). The mobile experience is superb and is the reference;
below the desktop breakpoint the arena renders exactly as before.

## Implemented: Figma B Tabbed Rail (2026-12-30)

- Breakpoint: viewport width >= 1100px (`DESKTOP_RAIL_MIN_WIDTH` in
  `src/components/desktopRail.ts`). Below that, the mobile layout
  (floating registers, circle buttons, lower sheets) is unchanged.
- Board: square, flush left/top/bottom, sized to the viewport height
  unless that would squeeze the rail under its 400px minimum, in
  which case the board shrinks (`desktopBoardSize`). The existing
  zoom/pan, toolbar, Recenter, and tile keyboard navigation are
  unchanged; board fitting now only insets for chrome that actually
  overlaps the board column, so rail chrome never shrinks the board.
- Rail (right, min 400px, content capped at 640px on ultrawide):
  ROBITS title + mode, phase subtitle, turn/coins-to-win, players
  pinned in one row (up to five) or two rows (six or more) with
  place/coins/lock and tap-to-center, the persistent 7 registers
  (with the greyed previous-turn row), pill tabs MENU / PROGRAM /
  CARDS (no Players tab on desktop), the selected tab's panel
  scrolling internally, and LOCK PROGRAM pinned at the rail bottom
  with a filled-register count. During playback Skip Playback
  replaces the pinned lock button. Registers and lock stay mounted
  across tab switches and playback; locking no longer closes the
  panel on desktop.
- Tabs reuse the exact mobile panel components (`ProgramPanelContent`,
  `CardsPanelContent`, `ScoreDisplay`, the Menu accordions) and carry
  the same badges (place, lock state, New) and aria-labels, with
  WAI-ARIA tab semantics: `role=tablist/tab/tabpanel`,
  `aria-selected`, roving tabindex, ArrowLeft/ArrowRight/Home/End.
  The Cards tab adds the mock's place/New header, hand 3-across with
  TRADE IN. Players are not duplicated inside Program/Cards.
- No API, WebMCP, webhook, or `llms.txt` change: layout only, same
  controls and states (themes via the existing CSS variables,
  tutorial targets, portal `/play`, consent suppression in game,
  reduced motion, screen-reader summaries all preserved).
- Coverage: `tests/regression/desktop-tabbed-rail.spec.ts` (1440x900
  flush geometry, persistence across tabs, tab keyboard, cards tab,
  playback skip in rail, 1280x800 and tall/narrow rail minimum,
  mobile 390x844 unchanged), unit tests for the geometry/tab-order
  helpers and the rail render, and the desktop case of
  `polytopia-circles.spec.ts` updated to the rail.

Remaining manual checks for Jonathan: play a full arcade and a
multiplayer game at desktop size (mouse and keyboard only), check
the tutorial at desktop width, a short/wide and an ultrawide window,
200% browser zoom (falls back to the mobile layout under 1100 CSS
px), and each theme's rail contrast. Merge to `dev` stays his call;
production still ships only in a batched release.

## Goals

- On desktop widths, give the board more real estate and make the whole
  arena feel designed for a large screen instead of a stretched phone.
- Reduce panel open/close churn with a mouse and keyboard: information a
  desktop player checks often (players/scores, program, cards, log) should
  be reachable with less clicking and less board occlusion.
- Keep one codebase and one set of components: responsive layout changes,
  not a separate desktop app or duplicated panels.
- Preserve every current behavior: circle buttons, lower sheets, board
  zoom/pan, playback, tutorial, and full accessibility including blind
  playability.

## Non-goals

- No mobile layout changes. Anything below the chosen desktop breakpoint
  must render exactly as today.
- No new game features, rules, or panels with new content. Same
  information, better arranged.
- No removal of the circle buttons or sheets on desktop without Jonathan
  explicitly choosing that from mockups; they are the learned interface.
- No hover-only information: anything revealed on hover must also be
  reachable by click and keyboard, and screen-reader output is unchanged.
- No changes to production, environment, or monetization. This branch is
  layout only.

## Audit: how desktop renders today (dev 7fb927b)

The arena is mobile-first with very few desktop-specific rules. In the
three core arena files, breakpoint usage is: `BattleArena.tsx` has 6
`sm:` and 2 `lg:` utilities, `GameBoard.tsx` has 9 `lg:` utilities (all
for the board toolbar), `ProgramCommands.tsx` has 7 `sm:` utilities and
no `lg:`/`xl:` at all. There is no `xl:` or `2xl:` rule anywhere in the
arena. Concretely:

- Shell: `src/components/BattleArena.tsx` is a fullscreen
  (`h-full w-full overflow-hidden`) column: floating `ActiveProgramBar`
  registers pinned to the top (`absolute inset-x-0 top-0`, full width,
  `sm:px-4`), the board filling the whole viewport behind everything, and
  the four circle buttons centered at the bottom. On a 27-inch monitor
  the registers stretch edge to edge, so the five program slots become
  very wide, low bars far from the board center.
- Board: `BoardGrid` in `src/components/game/GameBoard.tsx` sizes to
  `w-[min(100%,72dvh)]`, or `w-[min(100cqh,1100px)]` with container
  queries, `max-w-[1100px]`, square. So on a tall desktop window the
  board caps at 1100px and leaves large empty margins left and right;
  the 12x12 grid (`GRID_SIZE = 12`) could support bigger tiles. Default
  view is fill-height (`fillHeightScale`), whole-board fit via
  `wholeBoardScale`; zoom range 0.5x-4x via `react-zoom-pan-pinch`.
  Desktop initial scale is `DEFAULT_BOARD_SCALE = 0.9` (phones start at
  1), chosen by a `window.innerWidth < 1024` check.
- Board toolbar: the one real desktop feature. At `lg:` (1024px+) a
  draggable toolbar appears top-center (`hidden lg:block`) with zoom,
  whole-board, orientation toggle, and related controls; below `lg` only
  a compact subset shows. It floats over the board and can be dragged,
  which is good, but its default spot overlaps the top rows of the board.
- Panels/sheets: Menu, Players, Program, and Cards open as lower sheets:
  `absolute inset-x-0 bottom-0`, `max-h-[72dvh]`, full viewport width,
  content padded `px-4` with bottom padding to clear the circle buttons.
  On desktop a sheet is a 72%-of-screen-height band spanning the full
  monitor width, covering most of the board, with content (for example
  the Program move grid `grid-cols-4`, or the card hand capped at
  `max-w-md`/`max-w-xl` in `ProgramCommands.tsx`) left-aligned in a wide
  empty field. The Menu/settings panel is even bigger: `absolute inset-0`
  full-screen on every size.
- Circle buttons: fixed `h-14 w-14` (56px) at every size (`sm:` rules
  repeat the same size), centered, `lg:` only adds padding
  (`lg:px-6 lg:pb-4`). On desktop they sit far below the board center
  with large empty corners either side.
- Type and density: panel text stays at phone sizes (`text-[10px]`
  labels, `text-xs` buttons) even on large screens, while the board
  itself is capped; the result reads sparse rather than spacious.
- What already works on desktop and must be kept: mouse wheel zoom,
  drag pan, keyboard tile navigation (arrow keys + Enter on the
  `role="grid"` board), the draggable toolbar, hover states on tiles and
  buttons, and `BoardSummary`/live-region screen-reader output.

Net: desktop today is the phone layout scaled up, with a wider board cap
and a toolbar. The empty side margins, full-width sheets, and edge-to-edge
registers are the three biggest wastes of space.

## Options (pick from mockups, then implement one at a time)

Option A: Side dock layout at `xl:` (1280px+). Board centers in the
remaining space; a fixed-width right rail (about 360-420px) hosts the
currently open panel (Program/Cards/Players/Menu) instead of a lower
sheet, so opening a panel never covers the board. Circle buttons move to
a vertical rail or stay bottom-center of the board area. Registers stay
floating over the board but capped to board width. Biggest ease-of-use
win; biggest layout change; needs care with board refit
(`programPanelOpen` logic in `GameBoard`) and tutorial targets.

Option B: Centered capped sheets. Keep lower sheets but cap their width
(for example `max-w-3xl`, centered, rounded top corners already themed
via `--theme-panel-radius`), cap register bar width to match the board,
and center panel content. Smallest change, keeps the learned interface
identical, still covers the lower board while open. Good first step even
if Option A comes later.

Option C: Persistent desktop side information. At `xl:`, always show a
slim left column with players/scores (`ScoreDisplay` list variant already
exists) and turn/phase status, while Program/Cards remain sheets or a
dock. Cuts Players-panel trips; adds permanent chrome that must not
distract during playback.

Option D: Board real-estate pass only. Raise the 1100px board cap when
the viewport allows (for example cap by `min(100cqh, 1400px)` at `xl:`),
tune default scale and whole-board margins for large screens, move the
toolbar default position off the board's top rows, and use the side
margins for subtle themed backdrop instead of flat `--theme-bg`. Pure
beauty/space win, zero interaction change, safest first slice.

Option E: Desktop density and type pass. Larger panel type, bigger
circle buttons (for example 64px at `lg:`), wider card hand, and
multi-column Menu accordions at `lg:` so settings stop being a
full-screen phone page. Pairs well with B or D; on its own it does not
fix sheet occlusion.

Recommended order to evaluate: D first (safe, visible), then B, then a
mockup decision between A and C for the structural change, with E folded
into whichever structural option wins. Jonathan picks; this ordering is a
proposal, not a decision.

## Accessibility invariants

- Breakpoint changes are visual only: DOM order, landmarks, `aria-label`s,
  `aria-expanded`/`aria-controls` on circle buttons, sheet `role="region"`
  labels, and focus order stay identical at every width.
- Keyboard parity: arrow-key board navigation, Enter to select, visible
  focus rings (`focus-visible:ring-cyan-300` today), and panel open/close
  by keyboard all keep working; a side dock must not trap or lose focus
  when it swaps panel content.
- Screen-reader parity: `BoardSummary`, turn-result and phase live
  regions, and tile `describeTile` labels are untouched by layout.
- No hover-only content; tooltips supplement, never replace, labels.
- Zoom: layout must survive 200% browser zoom and narrow desktop windows
  (the breakpoint, not the device, decides; a half-screen window gets the
  phone layout and that is fine).
- `prefers-reduced-motion` behavior for sheet open/close animations is
  preserved in any dock variant.

## Performance budget

- Layout-only changes: no new dependencies, no new images, no added
  bundle weight beyond utility classes.
- Board cap increases must be checked for tile render cost: 144 tiles
  with effects at larger pixel sizes, especially during execution
  playback with `SpecialEffectOverlay` animations. Measure frame time in
  a replay before and after.
- No layout thrash on resize: board refit already goes through
  `ResizeObserver` in `GameBoard`; dock open/close must reuse that path,
  not add polling.

## Phased steps (each ends with a manual check gate)

Phase 0: This audit. Gate: Jonathan confirms the pain points match his
desktop experience and ranks ease of use vs. beauty vs. board size.

Phase 1: Real-size mockups/screenshots of Options A-E (static, using the
real components where possible) at 1280, 1440, and 1920 widths, plus a
half-screen window. Gate: Jonathan picks an option order by letter;
nothing is implemented from description alone.

Phase 2: First slice (proposed: Option D board real-estate, or B capped
sheets if he prefers). Behind the chosen breakpoint only; phone and
tablet rendering verified unchanged by screenshot comparison at 390 and
768 widths. Gate: Jonathan plays on desktop and phone; both must feel at
least as good as today.

Phase 3: Structural slice if chosen (A dock or C side info), one panel at
a time starting with Program, reusing existing panel content components
(`ProgramPanelContent`, `CardsPanelContent`, `ScoreDisplay`) unchanged.
Gate after each panel: full game played with mouse and keyboard only.

Phase 4: Density/type pass (Option E) and Menu layout at desktop widths.
Gate: settings, theme picker, log, and field status all reachable without
full-screen takeover, or Jonathan explicitly keeps full-screen Menu.

Phase 5: Hardening: 200% zoom, narrow windows, ultrawide, tutorial
targets (`data-tutorial-target` attributes) still pointing at the right
elements, playback and challenge pages checked, accessibility pass.
Gate: Jonathan's final desktop pass before any merge to `dev` is
proposed; merging stays his call.

## First small prototype slice proposal

Option D + the register cap from Option B, at `xl:` only: raise the
board cap, cap and center the floating register bar to the board width,
and move the toolbar's default position into the top margin. One small
diff in `GameBoard.tsx`/`ProgramCommands.tsx`, no panel behavior change,
easy to revert. Deliverable: before/after screenshots at 1440 and 1920
plus a phone screenshot proving no change, for Jonathan's verdict before
any sheet or dock work.

## Open questions for Jonathan

1. Which desktop sizes matter most: laptop (1280-1440), large monitor
   (1920+), ultrawide, or half-screen windows next to other apps?
2. Rank the three goals for desktop: ease of use, beauty, board real
   estate. Which one wins when they conflict?
3. Sheets on desktop: keep lower sheets (capped/centered), move to a side
   dock, or keep sheets for Program/Cards but dock Players/Menu?
4. Should any information be always visible on desktop (players/scores,
   log, turn status), or stay behind the circle buttons as today?
5. Circle buttons on desktop: keep bottom-center, move to a side rail, or
   grow them? Any keyboard shortcuts wanted (for example 1-4 for panels,
   Esc to close)?
6. Menu/settings full-screen on desktop: fine as is, or should it become
   a capped dialog/dock like the other panels?
7. Board size: is bigger always better, or is there a tile size beyond
   which the board feels too spread out to read at a glance?
