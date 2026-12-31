import React from "react";
import { TransformWrapper, TransformComponent } from "react-zoom-pan-pinch";
import { ZoomIn, ZoomOut, Maximize, Info, GripVertical, Rows3, Columns3, LocateFixed, Zap } from "lucide-react";
import { BattleState, Position, Team } from "../../types";
import { GRID_SIZE, isSamePos, COINS_TO_WIN, getColorHex, coinLabel } from "../../game/utils";
import { getRobotSymbol } from "../../utils/gameUIUtils";
import RobotPiece from "../../profile/RobotPiece";
import { BoardTile } from "./BoardTile";
import { BattleStatus } from "../BattleStatus";
import CoinIcon from "../CoinIcon";
import { pushToDataLayer } from "../../utils/gtm";
import { track, trackOncePerPageLoad } from "../../analytics";
import { playEffectSound, playHazardSound } from "../../game/sounds";

interface GameBoardProps {
  battle: BattleState;
  robotVisualDegrees: Record<string, number>;
  coinEffects: { id: string; pos: Position; kind?: "gain" | "loss" }[];
  activeTile: Position | null;
  onTileClick: (pos: Position) => void;
  isReplaying: boolean;
  isAlwaysSkip: boolean;
  isSkipping: boolean;
  setIsAlwaysSkip: (val: boolean) => void;
  setIsSkipping: (val: boolean) => void;
  onQuit: () => void;
  setShowMobileIntel: (val: boolean) => void;
  gameId?: string;
  isMultiplayer?: boolean;
  gameName?: string | null;
  onReset?: () => void;
  botSpeech?: { robotId: string; name: string; text: string } | null;
  /** Lower sheet open: board refits in the space above it. */
  programPanelOpen?: boolean;
  /** Center the view on a board position (Players panel tap). */
  centerRequest?: { position: Position; nonce: number } | null;
  /** Start fitted to the whole board instead of fill-height. */
  initialWholeBoard?: boolean;
  /** Test seam for the off-screen recenter delay. */
  offscreenRecenterDelayMs?: number;
  /** Portal embed: no exit-to-menu (there is no menu). */
  portalMode?: boolean;
  /** Desktop rail owns the zoom controls; hide the floating toolbar. */
  controlsInRail?: boolean;
  onBoardControlsReady?: (controls: BoardControls | null) => void;
}

export interface BoardControls {
  zoomIn: () => void;
  zoomOut: () => void;
  showWholeBoard: () => void;
  centerOnPlayer: () => void;
}

export const BOARD_OFFSCREEN_RECENTER_DELAY_MS = 5 * 1000;

type RectLike = Pick<DOMRect, "left" | "right" | "top" | "bottom" | "width" | "height">;

/** True only when no part of the board intersects the play area. */
export function isBoardFullyOffscreen(board: RectLike, viewport: RectLike) {
  if (board.width <= 0 || board.height <= 0 || viewport.width <= 0 || viewport.height <= 0) return false;
  return board.right <= viewport.left || board.left >= viewport.right ||
    board.bottom <= viewport.top || board.top >= viewport.bottom;
}

export const DEFAULT_BOARD_SCALE = 0.9;

/** Largest scale that fits the whole square board in the space
 * below the toolbar, with a small margin on every side. No
 * artificial cap: Show whole board uses the maximum space. */
export function wholeBoardScale(wrapperWidth: number, availHeight: number, topInset: number, gridWidth: number, gridHeight: number) {
  const margin = 8;
  return Math.min(
    (wrapperWidth - margin * 2) / gridWidth,
    (availHeight - topInset - margin) / gridHeight
  );
}

/** Default view scale: the square board fills the full height
 * between the program slots and the circle buttons (Polytopia
 * style), centered horizontally; on a tall phone the sides are
 * off-screen and reachable by panning. "Show whole board" still
 * fits everything with wholeBoardScale. */
export function fillHeightScale(availHeight: number, gridHeight: number) {
  return availHeight / gridHeight;
}

export interface BoardGridProps {
  battle: BattleState;
  robotVisualDegrees?: Record<string, number>;
  coinEffects?: { id: string; pos: Position; kind?: "gain" | "loss" }[];
  activeTile?: Position | null;
  onTileClick?: (pos: Position) => void;
  botSpeech?: { robotId: string; name: string; text: string } | null;
  className?: string;
  ariaLabel?: string;
  onPanStart?: () => void;
  /** False for spectator playback: playerRobot is just the first
   * recorded robot, so tiles must not call it "your robit". */
  isViewerPlayer?: boolean;
  /** Portal embed: tile callouts carry no profile links. */
  portalMode?: boolean;
}

/**
 * The one board renderer: live play, turn playback, and completed
 * match playback all draw through this grid, so bots, hazards,
 * walls, spawners, bullets, mines, effects, colors, and facing can
 * never drift into a lookalike approximation.
 */
export const BoardGrid: React.FC<BoardGridProps> = ({
  battle,
  robotVisualDegrees = {},
  coinEffects = [],
  activeTile: controlledActiveTile,
  onTileClick,
  botSpeech,
  className = "relative grid gap-0.5 w-[min(100%,72dvh)] supports-[width:1cqw]:w-[min(100cqh,1100px)] max-w-[1100px] aspect-square mx-auto",
  ariaLabel,
  onPanStart,
  isViewerPlayer = true,
  portalMode = false,
}) => {
  const gridSize = battle.gridSize || GRID_SIZE;
  // Hidden mines: only the viewer's own mines ever render, even if
  // an authoritative state reaches the board. Spectators see none.
  const visibleMines = isViewerPlayer
    ? (battle.mines ?? []).filter((m) => m.ownerId === battle.playerRobot.id)
    : [];
  // System shocks reroll after lock-in, so during turn-1
  // programming their shown positions mean nothing: hide them
  // until execution reveals the real tiles.
  const visibleHazards =
    battle.turnCount === 1 &&
    (battle.phase === "PROGRAMMING" || battle.phase === "WAITING") &&
    battle.lightningReroll !== false &&
    !battle.isTest
      ? battle.hazards.filter((h) => h.type !== "SHOCK")
      : battle.hazards;
  const [focusedTile, setFocusedTile] = React.useState<Position>(battle.playerRobot.position);
  const [internalActiveTile, setInternalActiveTile] = React.useState<Position | null>(null);
  const activeTile = controlledActiveTile !== undefined ? controlledActiveTile : internalActiveTile;
  const baseTileClick = onTileClick ?? ((pos: Position) => {
    setInternalActiveTile((prev) => (prev && isSamePos(prev, pos) ? null : pos));
  });
  const handleTileClick = (pos: Position) => {
    const hazardsHere = visibleHazards.filter((h) => isSamePos(h.pos, pos));
    if (hazardsHere.length) playHazardSound(hazardsHere[0].type);
    else if (battle.walls.some((w) => isSamePos(w, pos))) playEffectSound("wallHit");
    const opening = !(activeTile && isSamePos(activeTile, pos));
    if (opening) {
      const hazards = visibleHazards.filter((h) => isSamePos(h.pos, pos));
      const kind = isSamePos(battle.playerRobot.position, pos) ? "robot_self"
        : battle.enemies.some((e) => isSamePos(e.position, pos)) ? "robot_other"
        : (battle.bullets ?? []).some((b) => isSamePos(b.pos, pos)) ? "bullet"
        : visibleMines.some((m) => isSamePos(m.pos, pos)) ? "mine"
        : battle.walls.some((w) => isSamePos(w, pos)) ? "wall"
        : hazards.length ? (hazards[0].type === "SHOCK" ? "lightning" : String(hazards[0].type).toLowerCase())
        : battle.coins.some((c) => isSamePos(c, pos)) ? "coin" : "clear";
      trackOncePerPageLoad(`tile-${kind}`, "tile_callout_opened", {
        tile_kind: kind, hazard_count: hazards.length,
        phase: String(battle.phase).toLowerCase(), turn: battle.turnCount,
      });
    }
    baseTileClick(pos);
  };
  const boardPointerRef = React.useRef<{ id: number; x: number; y: number; dragged: boolean } | null>(null);
  const suppressTileClickRef = React.useRef(0);
  const onBoardPointerDown = (e: React.PointerEvent) => {
    if (boardPointerRef.current) {
      boardPointerRef.current.dragged = true;
      onPanStart?.();
      return;
    }
    boardPointerRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dragged: false };
  };
  const onBoardPointerMove = (e: React.PointerEvent) => {
    const start = boardPointerRef.current;
    if (!start || start.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) {
      start.dragged = true;
      onPanStart?.();
    }
  };
  const onBoardPointerEnd = (e: React.PointerEvent) => {
    const start = boardPointerRef.current;
    if (!start || start.id !== e.pointerId) return;
    if (start.dragged) suppressTileClickRef.current = Date.now();
    boardPointerRef.current = null;
  };
  const onBoardClickCapture = (e: React.MouseEvent) => {
    if (Date.now() - suppressTileClickRef.current < 500) {
      suppressTileClickRef.current = 0;
      e.preventDefault();
      e.stopPropagation();
    }
  };
  const handleGridKeyDown = (e: React.KeyboardEvent) => {
    const moves: Record<string, Position> = {
      ArrowUp: { x: focusedTile.x, y: Math.max(0, focusedTile.y - 1) },
      ArrowDown: { x: focusedTile.x, y: Math.min(gridSize - 1, focusedTile.y + 1) },
      ArrowLeft: { x: Math.max(0, focusedTile.x - 1), y: focusedTile.y },
      ArrowRight: { x: Math.min(gridSize - 1, focusedTile.x + 1), y: focusedTile.y },
    };
    if (moves[e.key]) {
      e.preventDefault();
      const next = moves[e.key];
      setFocusedTile(next);
      (e.currentTarget as HTMLElement)
        .querySelector<HTMLElement>(`[data-testid="tile-${next.x}-${next.y}"]`)
        ?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleTileClick(focusedTile);
    }
  };
  const describeTile = (pos: Position) => {
    const botHere = battle.enemies.find((en) => en.isBot && isSamePos(en.position, pos));
    // Label-in-name: visible "NAME BOT" nameplate leads the
    // accessible name for bot tiles.
    const parts = botHere
      ? [`${botHere.name} BOT`, `Column ${pos.x + 1}, row ${pos.y + 1}`]
      : [`Column ${pos.x + 1}, row ${pos.y + 1}`];
    if (isSamePos(battle.playerRobot.position, pos))
      parts.push(`${isViewerPlayer ? "your robit" : "robit"} ${battle.playerRobot.name}${battle.playerRobot.isBot ? " BOT, bot player" : ""}, facing ${["North", "East", "South", "West"][battle.playerRobot.facing]}, ${coinLabel(battle.playerRobot.coins)}`);
    const enemy = battle.enemies.find((en) => isSamePos(en.position, pos));
    if (enemy)
      parts.push(`${enemy.isBot ? "bot robit" : "robit"} ${enemy.name}${enemy.isBot ? " BOT, bot player" : ""}, facing ${["North", "East", "South", "West"][enemy.facing]}, ${coinLabel(enemy.coins)}`);
    const robotHere = [battle.playerRobot, ...battle.enemies].find((r) => isSamePos(r.position, pos));
    if (robotHere?.shieldActive) parts.push("shield up");
    if (robotHere?.drainedSlots) parts.push(`blast-drained ${robotHere.drainedSlots} slot${robotHere.drainedSlots > 1 ? "s" : ""}`);
    if (battle.walls.some((w) => isSamePos(w, pos))) parts.push("wall");
    if (battle.coins.some((c) => isSamePos(c, pos))) parts.push("coin");
    const ownMine = visibleMines.find((m) => isSamePos(m.pos, pos));
    if (ownMine) parts.push(ownMine.armed ? "your armed hidden mine" : "your hidden mine, inactive until you leave");
    if ((battle.bullets ?? []).some((b) => isSamePos(b.pos, pos))) parts.push("bullet");
    for (const h of visibleHazards.filter((hz) => isSamePos(hz.pos, pos)))
      parts.push(h.type === "SHOCK" ? "hazard lightning" : `hazard ${h.type.toLowerCase().replaceAll("_", " ")}`);
    const pullMagnets = visibleHazards.filter((h) =>
      h.type === "MAGNET" &&
      Math.abs(h.pos.x - pos.x) <= 1 &&
      Math.abs(h.pos.y - pos.y) <= 1 &&
      !isSamePos(h.pos, pos)
    );
    if (pullMagnets.length) {
      parts.push(
        `in the pull zone of ${pullMagnets.map((h) => `the magnet at column ${h.pos.x + 1}, row ${h.pos.y + 1}`).join(" and ")}; after each command it can pull a robit here onto the magnet tile, at most once per robit per turn, unless the robit landed on or started the turn on that magnet`
      );
    }
    if (parts.length === 1) parts.push("empty");
    return parts.join(", ");
  };
  return (
    <div
      data-testid="game-grid"
      data-tutorial-target="board"
      role="grid"
      aria-label={ariaLabel ?? `Game board, ${gridSize} by ${gridSize}. Use arrow keys to move between tiles, Enter to select a tile.`}
      onKeyDown={handleGridKeyDown}
      onPointerDownCapture={onBoardPointerDown}
      onPointerMoveCapture={onBoardPointerMove}
      onPointerUpCapture={onBoardPointerEnd}
      onPointerCancelCapture={onBoardPointerEnd}
      onClickCapture={onBoardClickCapture}
      className={className}
      style={{ gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))` }}
    >
      <SpecialEffectOverlay battle={battle} gridSize={gridSize} robotVisualDegrees={robotVisualDegrees} />
      {activeTile && visibleHazards.some((h) => h.type === "MAGNET" && isSamePos(h.pos, activeTile)) &&
        Array.from({ length: 9 }).map((_, i) => {
          const tile = { x: activeTile.x + (i % 3) - 1, y: activeTile.y + Math.floor(i / 3) - 1 };
          if (tile.x < 0 || tile.y < 0 || tile.x >= gridSize || tile.y >= gridSize) return null;
          const center = isSamePos(tile, activeTile);
          return (
            <div
              key={`magnet-zone-${tile.x}-${tile.y}`}
              data-testid={center ? "magnet-pull-center" : "magnet-pull-zone"}
              aria-hidden="true"
              className={`pointer-events-none absolute z-[15] rounded-sm ${center ? "border-[3px] border-purple-300 shadow-[inset_0_0_0_2px_rgba(168,85,247,0.75)]" : "border-2 border-dashed border-purple-400/90 bg-purple-500/15"}`}
              style={{
                width: `${100 / gridSize}%`,
                height: `${100 / gridSize}%`,
                left: `${(tile.x * 100) / gridSize}%`,
                top: `${(tile.y * 100) / gridSize}%`,
              }}
            />
          );
        })}
      {(battle.activeTiles ?? []).map((tile) => (
        <div
          key={`active-${tile.x}-${tile.y}`}
          data-testid="active-move-tile"
          aria-hidden="true"
          className="pointer-events-none absolute z-20 rounded-sm border-[3px] border-red-500 shadow-[inset_0_0_0_1px_rgba(239,68,68,0.65)]"
          style={{
            width: `${100 / gridSize}%`,
            height: `${100 / gridSize}%`,
            left: `${(tile.x * 100) / gridSize}%`,
            top: `${(tile.y * 100) / gridSize}%`,
          }}
        />
      ))}
      {Array.from({ length: gridSize }).map((_, y) => (
        <div key={y} role="row" className="contents">
          {Array.from({ length: gridSize }).map((__, x) => {
            const pos = { x, y };
            const isPlayer = isSamePos(battle.playerRobot.position, pos);
            const enemyRobot = battle.enemies.find((e) => isSamePos(e.position, pos));
            return (
              <BoardTile
                key={`${x}-${y}`}
                pos={pos}
                isPlayer={isPlayer}
                playerRobot={battle.playerRobot}
                enemyRobot={enemyRobot}
                speechText={botSpeech && enemyRobot && botSpeech.robotId === enemyRobot.id ? botSpeech.text : undefined}
                magnetPullRobotId={battle.activeEffect?.kind === "MAGNET" ? battle.activeEffect.robotId : null}
                isWall={battle.walls.some((w) => isSamePos(w, pos))}
                isCoin={battle.coins.some((c) => isSamePos(c, pos))}
                hazardsOnTile={visibleHazards.filter((h) => isSamePos(h.pos, pos))}
                allHazards={visibleHazards}
                turnCount={battle.turnCount}
                turnSequencing={battle.turnSequencing}
                robotVisualDegrees={robotVisualDegrees}
                coinEffects={coinEffects}
                hasMine={visibleMines.some((m) => isSamePos(m.pos, pos))}
                mineArmed={visibleMines.find((m) => isSamePos(m.pos, pos))?.armed}
                hasBullet={(battle.bullets ?? []).some((b) => isSamePos(b.pos, pos))}
                bulletDirection={(battle.bullets ?? []).find((b) => isSamePos(b.pos, pos))?.direction}
                overlayRobotIds={battle.activeEffect?.kind === "LASER" ? [battle.activeEffect.robotId, ...(battle.activeEffect.hitIds ?? []), ...(battle.activeEffect.blockedIds ?? [])] : battle.activeEffect?.kind === "CONVEYOR" ? (battle.activeEffect.riders ?? []).map((r) => r.robotId) : undefined}
                conveyorMoving={battle.activeEffect?.kind === "CONVEYOR"}
                activeTile={activeTile}
                onTileClick={handleTileClick}
                tabIndex={isSamePos(focusedTile, pos) ? 0 : -1}
                ariaLabel={describeTile(pos)}
                onFocus={() => setFocusedTile(pos)}
                portalMode={portalMode}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
};


const GameBoard: React.FC<GameBoardProps> = ({
  battle,
  robotVisualDegrees,
  coinEffects,
  activeTile,
  onTileClick,
  isReplaying,
  isAlwaysSkip,
  isSkipping,
  setIsAlwaysSkip,
  setIsSkipping,
  onQuit,
  setShowMobileIntel,
  gameId,
  isMultiplayer,
  gameName,
  onReset,
  botSpeech,
  programPanelOpen = true,
  centerRequest = null,
  initialWholeBoard = false,
  offscreenRecenterDelayMs = BOARD_OFFSCREEN_RECENTER_DELAY_MS,
  portalMode = false,
  controlsInRail = false,
  onBoardControlsReady,
}) => {
  const gridSize = battle.gridSize || GRID_SIZE;
  // Desktop board toolbar: orientation + drag offset. It starts in
  // the top of the board container; whole-board fitting reserves
  // space below it so it never covers tiles in that state.
  const [toolbarVertical, setToolbarVertical] = React.useState(false);
  const [toolbarOffset, setToolbarOffset] = React.useState({ x: 0, y: 0 });
  const toolbarDragRef = React.useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null);
  // The toolbar renders outside the zoom wrapper (so it centers on
  // the board container, not the shrink-wrapped transform box);
  // it reaches the zoom controls through this ref.
  const zoomUtilsRef = React.useRef<any>(null);
  // Board centering. "Centered" means the state after pressing
  // "Show whole board" in the zoom toolbar: whole board at the
  // default scale, centered horizontally and towards the top of
  // the available space while the programming panel is open (the
  // same position whether you press Show whole board with the
  // panel open, or center first and then open the panel). Opening
  // or closing the panel, or resizing, recenters only from that
  // state; any pan or zoom away from it is preserved exactly.
  const boardContainerRef = React.useRef<HTMLDivElement>(null);
  const showWholeBoardRef = React.useRef(true);
  const boardViewRef = React.useRef<"fill" | "fit">("fit");
  const programmaticTransformUntilRef = React.useRef(0);
  const settleTimersRef = React.useRef<ReturnType<typeof setTimeout>[]>([]);
  // Opening cinematic: start centered on the player's robit,
  // slowly zoom out to the whole board, translucent banner.
  const introEligibleRef = React.useRef(
    !portalMode && battle.turnCount === 1 && battle.phase === "PROGRAMMING" && !isReplaying
  );
  const introStateRef = React.useRef<"pending" | "running" | "done">(
    introEligibleRef.current ? "pending" : "done"
  );
  const [showGameStarting, setShowGameStarting] = React.useState(false);
  const introTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // Only a real user pan/zoom leaves whole-board state. Layout
  // shifts (panel open/close, resize) emit transform events too
  // and must not clear it, or the board stops recentering.
  const leaveWholeBoard = React.useCallback(() => {
    showWholeBoardRef.current = false;
    settleTimersRef.current.forEach(clearTimeout);
    settleTimersRef.current = [];
    if (introStateRef.current === "running") {
      introStateRef.current = "done";
      setShowGameStarting(false);
      if (introTimerRef.current) clearTimeout(introTimerRef.current);
      const utils = zoomUtilsRef.current;
      const state = utils?.instance?.transformState ?? utils?.state;
      if (utils && state) utils.setTransform(state.positionX, state.positionY, state.scale, 0);
    }
  }, []);
  // The whole-board transform for the current layout: scale that
  // fits the board in the available space at maximum size,
  // centered horizontally, and towards the top of the
  // available space while the programming panel is open. On
  // desktop the panel is in flow below the board, so opening it
  // shrinks the wrapper; the fit scale shrinks with it instead of
  // leaving the board overflowing behind the panel. On mobile the
  // panel overlays the board's bottom, so the available height
  // ends where the sheet starts.
  const desiredWholeBoard = React.useCallback((panelOpen: boolean, view: "fill" | "fit" = boardViewRef.current) => {
    const utils = zoomUtilsRef.current;
    const wrapper = utils?.instance?.wrapperComponent as HTMLElement | undefined;
    const content = utils?.instance?.contentComponent as HTMLElement | undefined;
    if (!wrapper || !content) return null;
    const wrapperRect = wrapper.getBoundingClientRect();
    if (wrapperRect.width === 0 || wrapperRect.height === 0) return null;
    const grid = wrapper.querySelector<HTMLElement>('[data-testid="game-grid"]');
    const gridWidth = grid?.offsetWidth ?? content.offsetWidth;
    const gridHeight = grid?.offsetHeight ?? content.offsetHeight;
    if (gridWidth === 0 || gridHeight === 0) return null;
    // The grid layer is fullscreen; the program registers and
    // circle buttons float above it. The default/whole-board
    // position fits between those floating items, but panning
    // (limitToBounds off) can slide the grid behind either.
    // Only chrome that actually overlaps the board column insets
    // the fit. In the desktop Tabbed Rail the registers, tabs,
    // and panel live in the right rail beside the board, so they
    // must not shrink or offset the flush square board; on mobile
    // they float full-width over it and still inset as before.
    const overlapsBoard = (rect?: DOMRect) =>
      !!rect && rect.width > 0 && rect.height > 0 &&
      rect.right > wrapperRect.left && rect.left < wrapperRect.right;
    const registers = document.querySelector<HTMLElement>('[data-testid="active-program"]');
    const registersRect = registers?.getBoundingClientRect();
    const circleBar = document.querySelector<HTMLElement>('[data-testid="circle-bar"]');
    const circleRect = circleBar?.getBoundingClientRect();
    const floatingTop = overlapsBoard(registersRect) && registersRect!.bottom > wrapperRect.top
      ? registersRect!.bottom - wrapperRect.top : 0;
    const floatingBottom = overlapsBoard(circleRect) && circleRect!.top < wrapperRect.bottom
      ? wrapperRect.bottom - circleRect!.top : 0;
    let availHeight = Math.max(0, wrapperRect.height - floatingTop - floatingBottom);
    if (panelOpen) {
      // Any lower sheet (Program/Players/Cards), not just Program:
      // the board refits into the space above it instead of the
      // sheet covering the bottom board rows.
      const sheet =
        document.getElementById("program-commands-sheet") ??
        document.querySelector<HTMLElement>('[data-testid^="arena-panel-"]');
      const sheetRect = sheet?.getBoundingClientRect();
      if (
        overlapsBoard(sheetRect) &&
        sheetRect!.top < wrapperRect.bottom &&
        sheetRect!.bottom > wrapperRect.top
      ) {
        availHeight = Math.max(0, sheetRect.top - wrapperRect.top - floatingTop);
      }
    }
    const margin = 8;
    // The zoom toolbar floats over the board's top edge; the
    // whole board sits below it, not under it.
    const toolbar = document.querySelector<HTMLElement>('[data-testid="board-toolbar"]');
    const toolbarRect = toolbar?.getBoundingClientRect();
    const topInset =
      overlapsBoard(toolbarRect) && toolbarRect!.bottom > wrapperRect.top
        ? Math.max(floatingTop, toolbarRect!.bottom - wrapperRect.top + margin)
        : floatingTop;
    const fitHeight = Math.max(0, availHeight - (topInset - floatingTop));
    // "Show whole board" is the maximum size that fits the full
    // view between the floating registers and circle buttons
    // (the desktop toolbar floats over the board, so it does not
    // shrink the fit); fill additionally reserves toolbar space.
    // Portal embeds keep an 8px breathing margin around the
    // whole board; the desktop rail layout is flush (no margin).
    const fitMargin = portalMode ? margin : 0;
    const scale = view === "fill"
      ? fillHeightScale(fitHeight, gridHeight)
      : Math.min(
          Math.max(0, wrapperRect.width - fitMargin * 2) / gridWidth,
          Math.max(0, availHeight - fitMargin * 2) / gridHeight
        );
    if (!(scale > 0)) return null;
    // Actual offsets, not assumed centering: when the grid is
    // taller than the content box, flex alignment leaves it at
    // the content top (offset 0), and assuming a negative
    // centered offset pushed the whole board down off the bottom.
    const gridLeftInContent = grid?.offsetLeft ?? (content.offsetWidth - gridWidth) / 2;
    const gridTopInContent = grid?.offsetTop ?? (content.offsetHeight - gridHeight) / 2;
    const x = wrapperRect.width / 2 - gridWidth * scale / 2 - gridLeftInContent * scale;
    const y = view === "fill"
      ? topInset - gridTopInContent * scale
      : floatingTop + availHeight / 2 - gridHeight * scale / 2 - gridTopInContent * scale;
    return { x, y, scale };
  }, []);
  const applyWholeBoard = React.useCallback(
    (panelOpen: boolean, animationTime = 0, view?: "fill" | "fit") => {
      const utils = zoomUtilsRef.current;
      if (!utils) return false;
      const desired = desiredWholeBoard(panelOpen, view);
      if (!desired) return false;
      programmaticTransformUntilRef.current = Date.now() + animationTime + 250;
      utils.setTransform(desired.x, desired.y, desired.scale, animationTime);
      return true;
    },
    [desiredWholeBoard]
  );
  const startIntro = React.useCallback(() => {
    if (introStateRef.current !== "pending") return introStateRef.current === "running";
    const utils = zoomUtilsRef.current;
    const wrapper = utils?.instance?.wrapperComponent as HTMLElement | undefined;
    const fit = desiredWholeBoard(false, "fit");
    const grid = wrapper?.querySelector<HTMLElement>('[data-testid="game-grid"]');
    if (!utils || !wrapper || !fit || !grid) return false;
    introStateRef.current = "running";
    boardViewRef.current = "fit";
    showWholeBoardRef.current = true;
    setShowGameStarting(true);
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      utils.setTransform(fit.x, fit.y, fit.scale, 0);
      introTimerRef.current = setTimeout(() => {
        introStateRef.current = "done";
        setShowGameStarting(false);
      }, 1200);
      return true;
    }
    const wrapperRect = wrapper.getBoundingClientRect();
    const registersRect = document.querySelector<HTMLElement>('[data-testid="active-program"]')?.getBoundingClientRect();
    const circleRect = document.querySelector<HTMLElement>('[data-testid="circle-bar"]')?.getBoundingClientRect();
    const overlapsIntro = (rect?: DOMRect) =>
      !!rect && rect.right > wrapperRect.left && rect.left < wrapperRect.right;
    const topInset = overlapsIntro(registersRect) ? Math.max(0, registersRect!.bottom - wrapperRect.top) : 0;
    const bottomInset = overlapsIntro(circleRect) ? Math.max(0, wrapperRect.bottom - circleRect!.top) : 0;
    const startScale = Math.min(4, Math.max(fit.scale * 2.4, wrapperRect.width / (grid.offsetWidth * 0.5)));
    const centerX = (grid.offsetLeft ?? 0) + ((battle.playerRobot.position.x + 0.5) / gridSize) * grid.offsetWidth;
    const centerY = (grid.offsetTop ?? 0) + ((battle.playerRobot.position.y + 0.5) / gridSize) * grid.offsetHeight;
    utils.setTransform(
      wrapperRect.width / 2 - centerX * startScale,
      topInset + (wrapperRect.height - topInset - bottomInset) / 2 - centerY * startScale,
      startScale,
      0
    );
    programmaticTransformUntilRef.current = Date.now() + 2650;
    requestAnimationFrame(() => {
      if (introStateRef.current !== "running") return;
      const settledFit = desiredWholeBoard(false, "fit") ?? fit;
      utils.setTransform(settledFit.x, settledFit.y, settledFit.scale, 2400);
    });
    introTimerRef.current = setTimeout(() => {
      introStateRef.current = "done";
      setShowGameStarting(false);
      applyWholeBoard(false, 0, "fit");
    }, 2800);
    return true;
  }, [applyWholeBoard, battle.playerRobot.position.x, battle.playerRobot.position.y, desiredWholeBoard, gridSize]);
  React.useEffect(() => () => {
    if (introTimerRef.current) clearTimeout(introTimerRef.current);
  }, []);

  // If the board is panned fully off-screen and stays there for
  // five seconds, offer a centered Recenter button. Panning any
  // part back into view hides it and resets the clock.
  const [showOffscreenRecenter, setShowOffscreenRecenter] = React.useState(false);
  const offscreenSinceRef = React.useRef<number | null>(null);
  React.useEffect(() => {
    const check = () => {
      const container = boardContainerRef.current;
      const grid = container?.querySelector<HTMLElement>('[data-testid="game-grid"]');
      if (!container || !grid) return;
      const offscreen = isBoardFullyOffscreen(grid.getBoundingClientRect(), container.getBoundingClientRect());
      if (!offscreen) {
        offscreenSinceRef.current = null;
        setShowOffscreenRecenter(false);
        return;
      }
      if (offscreenSinceRef.current === null) offscreenSinceRef.current = Date.now();
      if (Date.now() - offscreenSinceRef.current >= offscreenRecenterDelayMs) {
        setShowOffscreenRecenter(true);
      }
    };
    check();
    const timer = setInterval(check, 500);
    return () => clearInterval(timer);
  }, [offscreenRecenterDelayMs]);
  const didInitialCenterRef = React.useRef(false);
  const recenterIfWholeBoard = React.useCallback(() => {
    if (introStateRef.current === "running") return;
    if (introStateRef.current === "pending") {
      if (startIntro()) didInitialCenterRef.current = true;
      return;
    }
    if (!didInitialCenterRef.current) {
      // Only mark initial centering done once it actually
      // applied; zoom utils/layout may not be ready on first try.
      if (applyWholeBoard(programPanelOpen)) {
        didInitialCenterRef.current = true;
      }
      return;
    }
    if (!showWholeBoardRef.current) return;
    applyWholeBoard(programPanelOpen);
  }, [applyWholeBoard, programPanelOpen, startIntro]);
  React.useEffect(() => {
    const raf = requestAnimationFrame(recenterIfWholeBoard);
    // The programming sheet and sidebar can settle a beat after
    // first paint (fonts, tutorial card); re-apply once so the
    // initial whole-board position matches the settled layout.
    const timer = setTimeout(recenterIfWholeBoard, 400);
    // Panel open/close animates layout; re-apply as it settles so
    // the final position matches the settled available space.
    // Capture whole-board state now: layout animation can emit
    // transform events that would otherwise clear the flag before
    // the settle re-applies run. A user pan cancels these timers.
    const wasWholeBoard = showWholeBoardRef.current || !didInitialCenterRef.current;
    const settleTimers = [100, 300, 600].map((ms) =>
      setTimeout(() => {
        if (wasWholeBoard && introStateRef.current !== "running") applyWholeBoard(programPanelOpen);
      }, ms)
    );
    settleTimersRef.current = settleTimers;
    const retry = setInterval(() => {
      if (didInitialCenterRef.current) {
        clearInterval(retry);
        return;
      }
      recenterIfWholeBoard();
    }, 100);
    const stopRetry = setTimeout(() => clearInterval(retry), 3000);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      settleTimers.forEach(clearTimeout);
      clearInterval(retry);
      clearTimeout(stopRetry);
    };
  }, [programPanelOpen, recenterIfWholeBoard, applyWholeBoard]);
  React.useEffect(() => {
    const el = boardContainerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => recenterIfWholeBoard());
    observer.observe(el);
    const sheet = document.getElementById("program-commands-sheet");
    if (sheet) observer.observe(sheet);
    return () => observer.disconnect();
  }, [recenterIfWholeBoard, programPanelOpen]);
  const lastCenterNonceRef = React.useRef(0);
  React.useEffect(() => {
    if (!centerRequest || centerRequest.nonce === lastCenterNonceRef.current) return;
    lastCenterNonceRef.current = centerRequest.nonce;
    const utils = zoomUtilsRef.current;
    const wrapper = utils?.instance?.wrapperComponent as HTMLElement | undefined;
    const content = utils?.instance?.contentComponent as HTMLElement | undefined;
    if (!utils || !wrapper || !content) return;
    const grid = wrapper.querySelector<HTMLElement>('[data-testid="game-grid"]');
    if (!grid) return;
    leaveWholeBoard();
    const wrapperRect = wrapper.getBoundingClientRect();
    const registersRect = document.querySelector<HTMLElement>('[data-testid="active-program"]')?.getBoundingClientRect();
    const circleRect = document.querySelector<HTMLElement>('[data-testid="circle-bar"]')?.getBoundingClientRect();
    const overlaps = (rect?: DOMRect) =>
      !!rect && rect.right > wrapperRect.left && rect.left < wrapperRect.right;
    const topInset = overlaps(registersRect) ? Math.max(0, registersRect!.bottom - wrapperRect.top) : 0;
    const bottomInset = overlaps(circleRect) ? Math.max(0, wrapperRect.bottom - circleRect!.top) : 0;
    const scale = utils.instance?.transformState?.scale ?? utils.state?.scale ?? 1;
    const tileW = grid.offsetWidth / gridSize;
    const tileH = grid.offsetHeight / gridSize;
    const centerX = (grid.offsetLeft ?? 0) + (centerRequest.position.x + 0.5) * tileW;
    const centerY = (grid.offsetTop ?? 0) + (centerRequest.position.y + 0.5) * tileH;
    programmaticTransformUntilRef.current = Date.now() + 550;
    // Center the player, but never pan a board that fits out of
    // the viewport (corner players would push the far side off).
    const clampAxis = (value: number, min: number, max: number) =>
      min > max ? value : Math.min(max, Math.max(min, value));
    const x = clampAxis(
      wrapperRect.width / 2 - centerX * scale,
      wrapperRect.width - ((grid.offsetLeft ?? 0) + grid.offsetWidth) * scale,
      -(grid.offsetLeft ?? 0) * scale
    );
    const availHeight = wrapperRect.height - topInset - bottomInset;
    const y = clampAxis(
      topInset + availHeight / 2 - centerY * scale,
      topInset + availHeight - ((grid.offsetTop ?? 0) + grid.offsetHeight) * scale,
      topInset - (grid.offsetTop ?? 0) * scale
    );
    utils.setTransform(x, y, scale, 300);
  }, [centerRequest, gridSize, leaveWholeBoard]);
  const onToolbarDragStart = (e: React.PointerEvent) => {
    toolbarDragRef.current = { startX: e.clientX, startY: e.clientY, baseX: toolbarOffset.x, baseY: toolbarOffset.y };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onToolbarDragMove = (e: React.PointerEvent) => {
    const drag = toolbarDragRef.current;
    if (!drag) return;
    setToolbarOffset({ x: drag.baseX + e.clientX - drag.startX, y: drag.baseY + e.clientY - drag.startY });
  };
  const onToolbarDragEnd = () => { toolbarDragRef.current = null; };
  const boardControls = React.useMemo<BoardControls>(() => ({
    zoomIn: () => { trackOncePerPageLoad("zoom-in", "board_zoomed", { action: "in", surface: controlsInRail ? "desktop_rail" : "toolbar" }); leaveWholeBoard(); zoomUtilsRef.current?.zoomIn(); },
    zoomOut: () => { trackOncePerPageLoad("zoom-out", "board_zoomed", { action: "out", surface: controlsInRail ? "desktop_rail" : "toolbar" }); leaveWholeBoard(); zoomUtilsRef.current?.zoomOut(); },
    showWholeBoard: () => {
      trackOncePerPageLoad("board-whole", "board_centered", { action: "whole_board", surface: controlsInRail ? "desktop_rail" : "toolbar" });
      showWholeBoardRef.current = true;
      boardViewRef.current = "fit";
      applyWholeBoard(programPanelOpen, 300, "fit");
    },
    centerOnPlayer: () => {
      trackOncePerPageLoad("board-center-me", "board_centered", { action: "center_me", surface: controlsInRail ? "desktop_rail" : "toolbar" });
      leaveWholeBoard();
      const pos = battle.playerRobot.position;
      const tile = document.querySelector<HTMLElement>(`[data-testid="tile-${pos.x}-${pos.y}"]`);
      const currentScale = zoomUtilsRef.current?.instance?.transformState?.scale ?? zoomUtilsRef.current?.state?.scale;
      if (tile) zoomUtilsRef.current?.zoomToElement(tile, currentScale, 300);
      else zoomUtilsRef.current?.centerView(currentScale, 300);
    },
  }), [applyWholeBoard, battle.playerRobot.position, controlsInRail, leaveWholeBoard, programPanelOpen]);
  // Register a stable wrapper: boardControls identity changes as
  // the player moves, and re-registering (null -> controls) on
  // every change rerendered the arena and could stall the intro
  // zoom. The wrapper always calls the latest actions.
  const boardControlsRef = React.useRef(boardControls);
  boardControlsRef.current = boardControls;
  const stableBoardControls = React.useMemo<BoardControls>(() => ({
    zoomIn: () => boardControlsRef.current.zoomIn(),
    zoomOut: () => boardControlsRef.current.zoomOut(),
    showWholeBoard: () => boardControlsRef.current.showWholeBoard(),
    centerOnPlayer: () => boardControlsRef.current.centerOnPlayer(),
  }), []);
  React.useEffect(() => {
    onBoardControlsReady?.(controlsInRail ? stableBoardControls : null);
    return () => onBoardControlsReady?.(null);
  }, [stableBoardControls, controlsInRail, onBoardControlsReady]);
  const currentCoinsToWin = battle.coinsToWin || COINS_TO_WIN;
  const winningRobot = [battle.playerRobot, ...battle.enemies].find(
    (r) => r.coins >= currentCoinsToWin
  );
  // Never declare a winner over the final moves: the overlay
  // waits until replay finishes (manual Skip still ends replay).
  const isGameOver = !!winningRobot && !isReplaying;

  return (
    <div ref={boardContainerRef} onWheel={leaveWholeBoard} data-testid="play-area" className="relative flex h-full min-h-0 w-full touch-none select-none flex-col items-center justify-start overflow-hidden overscroll-none rounded-none border-0 bg-[var(--theme-bg)] p-0">
      <BattleStatus battle={battle} />

      <TransformWrapper
        initialScale={typeof window !== "undefined" && window.innerWidth < 1024 ? 1 : DEFAULT_BOARD_SCALE}
        minScale={0.5}
        maxScale={4}
        wheel={{ step: 0.1 }}
        doubleClick={{ disabled: true }}
        limitToBounds={false}
        centerOnInit
      >
        {(utils) => {
          zoomUtilsRef.current = utils;
          return (
            <TransformComponent
              wrapperClass="w-full flex-1 min-h-0 [container-type:size]"
              wrapperStyle={{ width: "100%", flex: "1 1 auto", minHeight: 0 }}
              contentClass="w-full h-full flex items-center justify-center"
              contentStyle={{ width: "100%", height: "100%" }}
            >
              <BoardGrid
                battle={battle}
                robotVisualDegrees={robotVisualDegrees}
                coinEffects={coinEffects}
                activeTile={activeTile}
                onTileClick={onTileClick}
                botSpeech={botSpeech}
                onPanStart={leaveWholeBoard}
                portalMode={portalMode}
              />
            </TransformComponent>
          );
        }}
      </TransformWrapper>
      {showGameStarting && (
        <div
          data-testid="game-starting-banner"
          role="status"
          className="game-starting-banner pointer-events-none absolute left-1/2 top-1/2 z-[55] rounded-2xl border border-cyan-300/40 bg-slate-950/55 px-6 py-3 text-center shadow-2xl backdrop-blur-sm"
        >
          <span className="font-orbitron text-lg font-black uppercase whitespace-nowrap tracking-[0.22em] text-cyan-300">
            Game Starting
          </span>
        </div>
      )}
      {showOffscreenRecenter && (
        <button
          type="button"
          data-testid="board-recenter"
          onClick={() => {
            trackOncePerPageLoad("board-recenter-offscreen", "board_centered", { action: "recenter_offscreen", surface: "offscreen_button" });
            offscreenSinceRef.current = null;
            setShowOffscreenRecenter(false);
            showWholeBoardRef.current = true;
            boardViewRef.current = "fit";
            applyWholeBoard(programPanelOpen, 300, "fit");
          }}
          className="absolute left-1/2 top-1/2 z-[60] flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full border-2 border-cyan-300 bg-slate-950/90 px-5 py-3 text-xs font-black uppercase tracking-widest text-cyan-200 shadow-2xl backdrop-blur-sm transition hover:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 active:scale-95"
        >
          <LocateFixed size={18} aria-hidden="true" />
          Recenter board
        </button>
      )}
      {!controlsInRail && (<div data-testid="board-toolbar" data-orientation={toolbarVertical ? "vertical" : "horizontal"} className={`absolute left-1/2 top-[calc(3.25rem+env(safe-area-inset-top))] z-[45] hidden ${initialWholeBoard ? "" : "lg:block"}`} style={{ transform: `translate(calc(-50% + ${toolbarOffset.x}px), ${toolbarOffset.y}px)` }}>
              <div className={`flex gap-2 bg-slate-900/80 p-1 rounded-md border border-slate-700/50 backdrop-blur-sm ${toolbarVertical ? "lg:flex-col" : ""}`}>
                {toolbarVertical && (
                  <>
                <button
                  type="button"
                  aria-label="Drag toolbar"
                  title="Drag toolbar"
                  onPointerDown={onToolbarDragStart}
                  onPointerMove={onToolbarDragMove}
                  onPointerUp={onToolbarDragEnd}
                  onPointerCancel={onToolbarDragEnd}
                  className="hidden lg:block cursor-grab touch-none p-2 hover:bg-slate-700 rounded text-slate-400 active:cursor-grabbing"
                >
                  <GripVertical size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setToolbarVertical((v) => !v)}
                  aria-label={toolbarVertical ? "Make toolbar horizontal" : "Make toolbar vertical"}
                  aria-pressed={toolbarVertical}
                  title={toolbarVertical ? "Make toolbar horizontal" : "Make toolbar vertical"}
                  className="hidden lg:block p-2 hover:bg-slate-700 rounded text-cyan-400"
                >
                  {toolbarVertical ? <Rows3 size={16} aria-hidden="true" /> : <Columns3 size={16} aria-hidden="true" />}
                </button>
                <hr aria-hidden="true" className={`hidden lg:block border-0 bg-slate-700/50 self-stretch ${toolbarVertical ? "h-px w-auto my-0.5" : "w-px h-auto mx-0.5"}`} />
                  </>
                )}
                <button
                  onClick={boardControls.zoomIn}
                  aria-label="Zoom in"
                  className="p-2 hover:bg-slate-700 rounded text-cyan-400"
                >
                  <ZoomIn size={16} />
                </button>
                <button
                  onClick={boardControls.zoomOut}
                  aria-label="Zoom out"
                  className="p-2 hover:bg-slate-700 rounded text-cyan-400"
                >
                  <ZoomOut size={16} />
                </button>
                <button
                  onClick={boardControls.showWholeBoard}
                  aria-label="Show whole board"
                  title="Show whole board"
                  className="p-2 hover:bg-slate-700 rounded text-cyan-400"
                >
                  <Maximize size={16} />
                </button>
                <button
                  onClick={boardControls.centerOnPlayer}
                  aria-label="Center on my player"
                  title="Center on my player"
                  className="p-2 hover:bg-slate-700 rounded text-cyan-400"
                >
                  <LocateFixed size={16} />
                </button>
                <button
                  onClick={() => {
                    setShowMobileIntel(true);
                    track("intel_opened", { surface: "board_toolbar" });
                    pushToDataLayer({
                      event: "hazard_intel_viewed",
                      location: "mobile_modal",
                    });
                  }}
                  aria-label="Intel"
                  title="Intel"
                  className="p-1.5 hover:bg-slate-700 rounded text-cyan-400 lg:hidden"
                >
                  <Info size={16} />
                </button>
                {!toolbarVertical && (
                  <>
                <hr aria-hidden="true" className={`hidden lg:block border-0 bg-slate-700/50 self-stretch ${toolbarVertical ? "h-px w-auto my-0.5" : "w-px h-auto mx-0.5"}`} />
                <button
                  type="button"
                  onClick={() => setToolbarVertical((v) => !v)}
                  aria-label={toolbarVertical ? "Make toolbar horizontal" : "Make toolbar vertical"}
                  aria-pressed={toolbarVertical}
                  title={toolbarVertical ? "Make toolbar horizontal" : "Make toolbar vertical"}
                  className="hidden lg:block p-2 hover:bg-slate-700 rounded text-cyan-400"
                >
                  {toolbarVertical ? <Rows3 size={16} aria-hidden="true" /> : <Columns3 size={16} aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  aria-label="Drag toolbar"
                  title="Drag toolbar"
                  onPointerDown={onToolbarDragStart}
                  onPointerMove={onToolbarDragMove}
                  onPointerUp={onToolbarDragEnd}
                  onPointerCancel={onToolbarDragEnd}
                  className="hidden lg:block cursor-grab touch-none p-2 hover:bg-slate-700 rounded text-slate-400 active:cursor-grabbing"
                >
                  <GripVertical size={16} aria-hidden="true" />
                </button>
                  </>
                )}
              </div>
      </div>)}
      {isGameOver && winningRobot && (
        <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center z-50 rounded-lg backdrop-blur-sm p-6 text-center transition:all duration-300">
          <h2 className="text-4xl font-orbitron font-black text-white mb-4 px-4 py-2 uppercase tracking-widest">
            {winningRobot.name} WINS!
          </h2>
          <button
            onClick={() => {
              if (onReset) onReset();
            }}
            className="bg-cyan-500 hover:bg-cyan-400 text-black font-orbitron font-bold py-2 px-8 rounded-sm transition-all uppercase neon-glow-cyan transform hover:scale-105 active:scale-95 text-base"
          >
            {isMultiplayer ? "CONTINUE" : "PLAY AGAIN"}
          </button>
          {!isMultiplayer && !portalMode && (
            <button
              onClick={onQuit}
              className="mt-3 border border-white/60 bg-slate-900/80 hover:bg-slate-800 text-white font-orbitron font-bold py-2 px-8 rounded-sm transition-all uppercase text-sm"
            >
              EXIT TO MENU
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default GameBoard;

/**
 * Playback animation for specials. The bullet is one element that
 * travels continuously from the shooter's tile to the far edge over
 * the snapshot's display time (Web Animations transform), not a
 * tile-by-tile jump. Blast pulses its 3x3 ring; shield is drawn as
 * a ring on the robot tile itself (BoardTile).
 */
function ConveyorGlideRobot({ robot, from, to, tilePct, deg, snapshotIndex }: any) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!ref.current) return;
    const reduced = typeof window !== "undefined" &&
      (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
        document.documentElement.dataset.hazardAnimations === "off");
    if (reduced) return;
    const anim = ref.current.animate(
      [
        { left: `${(from.x + 0.5) * tilePct}%`, top: `${(from.y + 0.5) * tilePct}%`, transform: `translate(-50%, -50%) rotate(${deg}deg)` },
        { left: `${(to.x + 0.5) * tilePct}%`, top: `${(to.y + 0.5) * tilePct}%`, transform: `translate(-50%, -50%) rotate(${deg}deg)` },
      ],
      { duration: 700, easing: "cubic-bezier(0.3, 0, 0.2, 1)", fill: "forwards" }
    );
    return () => anim.cancel();
  }, [snapshotIndex]);
  return (
    <div
      ref={ref}
      data-testid={`conveyor-glide-${robot.id}`}
      data-conveyor-from={`${from.x},${from.y}`}
      data-conveyor-to={`${to.x},${to.y}`}
      className="absolute z-10"
      style={{
        width: `${tilePct * 0.8}%`, height: `${tilePct * 0.8}%`,
        left: `${(to.x + 0.5) * tilePct}%`, top: `${(to.y + 0.5) * tilePct}%`,
        transform: `translate(-50%, -50%) rotate(${deg}deg)`,
        filter: robot.shieldActive ? "drop-shadow(0 0 6px rgba(103,232,249,0.95))" : undefined,
      }}
    >
      <RobotPiece source={robot} color={getColorHex(robot.color)} className="h-full w-full" />
    </div>
  );
}

function SpecialEffectOverlay({ battle, gridSize, robotVisualDegrees }: { battle: BattleState; gridSize: number; robotVisualDegrees: Record<string, number> }) {
  const effect: any = battle.activeEffect;
  const bulletRef = React.useRef<HTMLDivElement>(null);
  const magnetRobotRef = React.useRef<HTMLDivElement>(null);
  const tilePct = 100 / gridSize;
  // Magnet pull: slide the robot from its tile into the magnet
  // tile over the snapshot's display time. The tile copy is
  // hidden meanwhile (BoardTile magnetPullRobotId), so the robot
  // never disappears/reappears. Reduced motion: no slide, the
  // robot sits on the magnet tile with a static highlight ring.
  React.useEffect(() => {
    if (!effect || effect.kind !== "MAGNET" || !magnetRobotRef.current || !effect.to) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const deg = robotVisualDegrees[effect.robotId] ?? 0;
    const anim = magnetRobotRef.current.animate(
      [
        { left: `${(effect.from.x + 0.5) * tilePct}%`, top: `${(effect.from.y + 0.5) * tilePct}%`, transform: `translate(-50%, -50%) rotate(${deg}deg) scale(1)` },
        { transform: `translate(-50%, -50%) rotate(${deg}deg) scale(0.92)`, offset: 0.55 },
        { left: `${(effect.to.x + 0.5) * tilePct}%`, top: `${(effect.to.y + 0.5) * tilePct}%`, transform: `translate(-50%, -50%) rotate(${deg}deg) scale(1)` },
      ],
      { duration: 700, easing: "cubic-bezier(0.3, 0, 0.2, 1)", fill: "forwards" }
    );
    return () => anim.cancel();
  }, [effect?.snapshotIndex, effect?.kind]);
  React.useEffect(() => {
    if (!effect || (effect.kind !== "SHOOT" && effect.kind !== "BULLET") || !bulletRef.current) return;
    const end = effect.to || effect.tiles[effect.tiles.length - 1] || effect.from;
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    // Animate left/top in tile percentages, linearly. (The old
    // translate(%) was relative to the bullet's own size, so it only
    // travelled a fraction of a tile and appeared to jump.)
    const anim = bulletRef.current.animate(
      [
        { left: `${(effect.from.x + 0.5) * tilePct}%`, top: `${(effect.from.y + 0.5) * tilePct}%`, opacity: 1 },
        { left: `${(end.x + 0.5) * tilePct}%`, top: `${(end.y + 0.5) * tilePct}%`, opacity: 1, offset: 0.9 },
        { left: `${(end.x + 0.5) * tilePct}%`, top: `${(end.y + 0.5) * tilePct}%`, opacity: 0 },
      ],
      { duration: 750, easing: "linear", fill: "forwards" }
    );
    return () => anim.cancel();
  }, [effect?.snapshotIndex, effect?.kind]);
  if (!effect) return null;
  if (effect.kind === "CONVEYOR") {
    const riders = (effect.riders ?? [])
      .map((r: any) => ({ ...r, robot: [battle.playerRobot, ...battle.enemies].find((x) => x.id === r.robotId) }))
      .filter((r: any) => r.robot);
    if (!riders.length) return null;
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30">
        {riders.map((r: any) => (
          <ConveyorGlideRobot
            key={r.robotId} robot={r.robot} from={r.from} to={r.to} tilePct={tilePct}
            deg={robotVisualDegrees[r.robotId] || r.robot.facing * 90}
            snapshotIndex={effect.snapshotIndex}
          />
        ))}
      </div>
    );
  }
  if (effect.kind === "COIN_PULL") {
    // Magnet Pull card: every pulled coin flies from its tile
    // into the robit; the received-coin rise over the robit is
    // triggered separately by playback (onCoinCollect).
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-40">
        {(effect.tiles ?? []).map((tile: any, i: number) => (
          <div
            key={`${tile.x}-${tile.y}-${i}`}
            data-testid="coin-pull-fly"
            className="coin-pull-fly absolute drop-shadow-[0_0_10px_rgba(253,224,71,0.9)]"
            style={{
              width: `${tilePct * 0.56}%`,
              height: `${tilePct * 0.56}%`,
              left: `${(effect.from.x + 0.5) * tilePct}%`,
              top: `${(effect.from.y + 0.5) * tilePct}%`,
              transform: "translate(-50%, -50%)",
              ["--pull-from-left" as any]: `${(tile.x + 0.5) * tilePct}%`,
              ["--pull-from-top" as any]: `${(tile.y + 0.5) * tilePct}%`,
              ["--pull-to-left" as any]: `${(effect.from.x + 0.5) * tilePct}%`,
              ["--pull-to-top" as any]: `${(effect.from.y + 0.5) * tilePct}%`,
            }}
          >
            <CoinIcon still />
          </div>
        ))}
      </div>
    );
  }
  if (effect.kind === "LIGHTNING") {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30">
        {(effect.tiles ?? []).map((t: any) => (
          <div
            key={`${t.x}-${t.y}`}
            data-testid="lightning-strike"
            className="absolute flex items-center justify-center rounded-sm bg-yellow-300/25 motion-safe:animate-pulse"
            style={{ width: `${tilePct}%`, height: `${tilePct}%`, left: `${t.x * tilePct}%`, top: `${t.y * tilePct}%` }}
          >
            <Zap className="h-3/5 w-3/5 text-yellow-300" fill="currentColor" />
          </div>
        ))}
      </div>
    );
  }
  if (effect.kind === "SHOOT" || effect.kind === "BULLET" || effect.kind === "MINE") {
    if (effect.kind === "MINE" && !effect.from && !(effect.tiles?.length)) return null;
    const end = effect.to || effect.tiles[effect.tiles.length - 1] || effect.from;
    const hitRobots = [battle.playerRobot, ...battle.enemies].filter((r) => effect.hitIds?.includes(r.id));
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30">
        {effect.kind !== "MINE" && (
          <div
            ref={bulletRef}
            data-testid="bullet"
            className="absolute bg-amber-300 shadow-[0_0_12px_rgba(252,211,77,0.95)]"
            style={{
              width: `${tilePct * 0.3}%`,
              height: `${tilePct * 0.52}%`,
              left: `${(end.x + 0.5) * tilePct}%`,
              top: `${(end.y + 0.5) * tilePct}%`,
              borderRadius: "50% 50% 14% 14% / 42% 42% 10% 10%",
              transform: `translate(-50%, -50%) rotate(${(effect.direction ?? 0) * 90}deg)`,
            }}
          />
        )}
        {effect.kind === "MINE" && (effect.mineAction === "exploded" || effect.mineAction === "blocked") && (
          <div
            data-testid="mine-explosion"
            className="absolute rounded-full border-4 border-orange-400 bg-orange-500/40 motion-safe:animate-ping"
            style={{
              width: `${tilePct}%`,
              height: `${tilePct}%`,
              left: `${end.x * tilePct}%`,
              top: `${end.y * tilePct}%`,
            }}
          />
        )}
        {hitRobots.map((r) => (
          <div
            key={r.id}
            data-testid="hit-flash"
            className="absolute rounded-full border-4 border-red-500 bg-red-500/30 motion-safe:animate-ping"
            style={{
              width: `${tilePct}%`,
              height: `${tilePct}%`,
              left: `${r.position.x * tilePct}%`,
              top: `${r.position.y * tilePct}%`,
            }}
          />
        ))}
      </div>
    );
  }
  if (effect.kind === "MAGNET" && effect.to) {
    const robot = [battle.playerRobot, ...battle.enemies].find((r) => r.id === effect.robotId);
    const deg = robot ? (robotVisualDegrees[robot.id] || robot.facing * 90) : 0;
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30">
        {/* Magnet pulsing/pulling: expanding rings on the magnet tile */}
        <div
          data-testid="magnet-pulse"
          className="absolute rounded-full border-4 border-purple-400/90 bg-purple-500/20 motion-safe:animate-ping"
          style={{
            width: `${tilePct}%`,
            height: `${tilePct}%`,
            left: `${effect.to.x * tilePct}%`,
            top: `${effect.to.y * tilePct}%`,
          }}
        />
        <div
          className="absolute rounded-full border-2 border-purple-300 shadow-[0_0_14px_rgba(192,132,252,0.95)] motion-safe:animate-pulse"
          style={{
            width: `${tilePct * 0.96}%`,
            height: `${tilePct * 0.96}%`,
            left: `${(effect.to.x + 0.02) * tilePct}%`,
            top: `${(effect.to.y + 0.02) * tilePct}%`,
          }}
        />
        {robot && (
          <div
            ref={magnetRobotRef}
            data-testid="magnet-pull-robot"
            className="absolute z-10"
            style={{
              width: `${tilePct * 0.8}%`,
              height: `${tilePct * 0.8}%`,
              left: `${(effect.to.x + 0.5) * tilePct}%`,
              top: `${(effect.to.y + 0.5) * tilePct}%`,
              transform: `translate(-50%, -50%) rotate(${deg}deg)`,
            }}
          >
            <RobotPiece source={robot} color={getColorHex(robot.color)} className="h-full w-full" />
          </div>
        )}
      </div>
    );
  }
  if (effect.kind === "LASER") {
    const end = effect.tiles[effect.tiles.length - 1] || effect.from;
    const horizontal = end.y === effect.from.y;
    // Beam draws over tile effects but under the robots: tile copies
    // of the shooter and everyone in line are hidden (BoardTile
    // overlayRobotIds) and redrawn here above the beam, so it looks
    // like it originates from the shooter.
    const aboveIds = [effect.robotId, ...(effect.hitIds ?? []), ...(effect.blockedIds ?? [])];
    const aboveRobots = [battle.playerRobot, ...battle.enemies].filter((r) => aboveIds.includes(r.id));
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30">
        <div
          data-testid="laser-beam"
          className="absolute rounded-full bg-fuchsia-400 shadow-[0_0_14px_rgba(232,121,249,0.95)] motion-safe:animate-pulse"
          style={horizontal ? {
            height: `${tilePct * 0.22}%`,
            top: `${(effect.from.y + 0.5) * tilePct}%`,
            left: `${(Math.min(effect.from.x, end.x) + 0.5) * tilePct}%`,
            width: `${Math.abs(end.x - effect.from.x) * tilePct}%`,
            transform: "translateY(-50%)",
          } : {
            width: `${tilePct * 0.22}%`,
            left: `${(effect.from.x + 0.5) * tilePct}%`,
            top: `${(Math.min(effect.from.y, end.y) + 0.5) * tilePct}%`,
            height: `${Math.abs(end.y - effect.from.y) * tilePct}%`,
            transform: "translateX(-50%)",
          }}
        />
        {aboveRobots.map((r) => (
          <div
            key={r.id}
            data-testid={`laser-robot-${r.id}`}
            className="absolute z-10"
            style={{
              width: `${tilePct * 0.8}%`,
              height: `${tilePct * 0.8}%`,
              left: `${(r.position.x + 0.5) * tilePct}%`,
              top: `${(r.position.y + 0.5) * tilePct}%`,
              transform: `translate(-50%, -50%) rotate(${robotVisualDegrees[r.id] || r.facing * 90}deg)`,
              filter: r.shieldActive ? "drop-shadow(0 0 6px rgba(103,232,249,0.95))" : undefined,
            }}
          >
            <RobotPiece source={r} color={getColorHex(r.color)} className="h-full w-full" />
          </div>
        ))}
      </div>
    );
  }
  if (effect.kind === "BLAST") {
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30">
        <div
          data-testid="blast-square"
          className="blast-square absolute rounded-[18%] border-4 border-orange-400/90 bg-orange-500/15"
          style={{
            width: `${tilePct * 3}%`,
            height: `${tilePct * 3}%`,
            left: `${(effect.from.x - 1) * tilePct}%`,
            top: `${(effect.from.y - 1) * tilePct}%`,
          }}
        />
        {(effect.tiles ?? []).map((t: any) => {
          const dx = t.x - effect.from.x;
          const dy = t.y - effect.from.y;
          return (
            <div
              key={`${t.x}-${t.y}`}
              data-testid="blast-wave"
              data-direction={`${dx},${dy}`}
              className="absolute overflow-hidden rounded-sm"
              style={{
                width: `${tilePct}%`,
                height: `${tilePct}%`,
                left: `${t.x * tilePct}%`,
                top: `${t.y * tilePct}%`,
              }}
            >
              <div
                className="blast-wave-fill h-full w-full bg-orange-400/50"
                style={{ ["--blast-dx" as any]: dx, ["--blast-dy" as any]: dy }}
              />
            </div>
          );
        })}
      </div>
    );
  }
  return null;
}
