import React from "react";
import { createPortal } from "react-dom";
import { Position, RobotState, Hazard, TurnSequencingMode } from "../../types";
import { isSamePos, getColorHex } from "../../game/utils";
import { BrickWall, ChevronLeft, ChevronRight, Coins } from "lucide-react";
import ProfileLink from "../ProfileLink";
import PlayerTags from "../PlayerTags";
import UserAvatar from "../UserAvatar";
import HazardIcon from "../HazardIcon";
import CoinIcon from "../CoinIcon";
import { getRobotSymbol, getTileDescription } from "../../utils/gameUIUtils";
import RobotPiece from "../../profile/RobotPiece";
import { getWarpPairInfo } from "../../game/warps";

interface BoardTileProps {
  pos: Position;
  isPlayer: boolean;
  playerRobot: RobotState;
  enemyRobot?: RobotState;
  isWall: boolean;
  isCoin: boolean;
  hazardsOnTile: Hazard[];
  allHazards?: Hazard[];
  turnCount: number;
  turnSequencing?: TurnSequencingMode;
  robotVisualDegrees: Record<string, number>;
  coinEffects: { id: string; pos: Position; kind?: "gain" | "loss" }[];
  hasMine?: boolean;
  /** Own mine only: false while the placer still stands on it. */
  mineArmed?: boolean;
  hasBullet?: boolean;
  activeTile: Position | null;
  onTileClick: (pos: Position) => void;
  tabIndex?: number;
  ariaLabel?: string;
  onFocus?: () => void;
  speechText?: string;
  /** Robot being slid by a magnet pull; overlay draws it in motion. */
  magnetPullRobotId?: string | null;
  /** Robots the overlay redraws above an effect (e.g. laser beam). */
  overlayRobotIds?: string[];
  /** Direction a stationary bullet on this tile is travelling. */
  bulletDirection?: number;
  /** Conveyor movement phase: every belt tile scrolls. */
  conveyorMoving?: boolean;
  /** Portal embed: no profile links out of the game. */
  portalMode?: boolean;
}

export const BoardTile: React.FC<BoardTileProps> = ({
  pos,
  isPlayer,
  playerRobot,
  enemyRobot,
  isWall,
  isCoin,
  hazardsOnTile,
  allHazards,
  turnCount,
  turnSequencing,
  robotVisualDegrees,
  coinEffects,
  hasMine,
  mineArmed,
  hasBullet,
  activeTile,
  onTileClick,
  tabIndex = -1,
  ariaLabel,
  onFocus,
  speechText,
  magnetPullRobotId,
  overlayRobotIds,
  bulletDirection,
  conveyorMoving = false,
  portalMode = false,
}) => {
  const { x, y } = pos;
  const [calloutPage, setCalloutPage] = React.useState(0);
  React.useEffect(() => { setCalloutPage(0); }, [activeTile?.x, activeTile?.y]);
  // Tile info callout: rendered in a body portal, anchored to the
  // tile's on-screen rect so it points at the tile and tracks it
  // through pan/zoom, clamped inside the viewport. Its size scales
  // with the board zoom (tile rect vs unscaled tile size), within
  // readable bounds. Inside the board it would be clipped by the
  // board's overflow and could not clamp to the viewport.
  const tileRef = React.useRef<HTMLDivElement>(null);
  const isActive = !!activeTile && isSamePos(activeTile, pos);
  const [calloutAnchor, setCalloutAnchor] = React.useState<{
    left: number; top: number; width: number; fontSize: number;
    arrowLeft: number; below: boolean;
  } | null>(null);
  React.useEffect(() => {
    if (!isActive) { setCalloutAnchor(null); return; }
    const update = () => {
      const tile = tileRef.current;
      if (!tile) return;
      const rect = tile.getBoundingClientRect();
      // Constant readable size at every board zoom/pan.
      const width = Math.min(240, Math.max(160, window.innerWidth - 16));
      const fontSize = 14;
      const margin = 8;
      const gap = 10;
      // Decide above/below from the tile position alone (never
      // from the callout's current height), and anchor the edge
      // nearest the tile: above the tile the callout is
      // bottom-anchored via translateY(-100%), below it is
      // top-anchored. Paging between callout slides changes the
      // height, but the anchored edge never moves, so navigating
      // slides cannot close/reopen or flash the callout.
      const below = rect.top < 240 && window.innerHeight - rect.bottom > rect.top;
      const left = Math.min(
        Math.max(rect.left + rect.width / 2 - width / 2, margin),
        Math.max(margin, window.innerWidth - width - margin)
      );
      const top = below
        ? Math.min(rect.bottom + gap, Math.max(margin, window.innerHeight - 260 - margin))
        : Math.max(rect.top - gap, Math.min(window.innerHeight - margin, 260 + margin));
      const arrowLeft = Math.min(Math.max(rect.left + rect.width / 2 - left, 14), width - 14);
      setCalloutAnchor((prev) =>
        prev &&
        Math.abs(prev.left - left) < 1 && Math.abs(prev.top - top) < 1 &&
        Math.abs(prev.width - width) < 1 && prev.below === below
          ? prev
          : { left, top, width, fontSize, arrowLeft, below }
      );
    };
    update();
    const id = window.setInterval(update, 50);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [isActive]);

  return (
    <div
      ref={tileRef}
      data-testid={`tile-${x}-${y}`}
      data-tutorial-target={`tile-${x}-${y}`}
      role="gridcell"
      tabIndex={tabIndex}
      aria-label={ariaLabel}
      aria-selected={!!activeTile && isSamePos(activeTile, pos)}
      onFocus={onFocus}
      onClick={() => onTileClick(pos)}
      className={`aspect-square rounded-sm border border-[color:var(--theme-tile-border)] bg-[var(--theme-tile-bg)] flex items-center justify-center relative transition-all duration-300`}
    >
      {isWall && (
        <BrickWall
          size="70%"
          className="text-slate-400 fill-slate-800/50"
        />
      )}
      {isCoin && (
        <div
          data-testid="tile-coin"
          className={`absolute left-1/2 top-1/2 z-[5] -translate-x-1/2 -translate-y-1/2 ${
            hazardsOnTile.some((h) => h.type === "COIN_SPAWNER")
              ? "h-[42%] w-[42%]"
              : "h-[56%] w-[56%]"
          }`}
        >
          <CoinIcon still={hazardsOnTile.some((h) => h.type === "COIN_SPAWNER")} />
        </div>
      )}
      {hazardsOnTile.length > 0 && (
        <div className="opacity-70 flex items-center justify-center w-full h-full relative">
          {hazardsOnTile.map((h, hIdx) => (
            <div
              key={hIdx}
              className="absolute inset-0 flex items-center justify-center"
            >
              <HazardIcon
                type={h.type}
                hazard={h}
                dir={h.dir}
                turnCount={turnCount}
                hasCoin={isCoin}
                isOccupied={isPlayer || !!enemyRobot}
                pos={pos}
                warpPair={h.type === "WARP" ? getWarpPairInfo(allHazards ?? hazardsOnTile, h) : undefined}
                conveyorMoving={conveyorMoving}
              />
            </div>
          ))}
        </div>
      )}
      {isPlayer && magnetPullRobotId !== playerRobot.id && !overlayRobotIds?.includes(playerRobot.id) && (
        <div
          data-testid={`robot-${playerRobot.id}`}
          className="absolute top-1/2 left-1/2 z-10 w-4/5 h-4/5 transition-all duration-300 ease-in-out"
          style={{
            transform: `translate(-50%, -50%) rotate(${
              robotVisualDegrees[playerRobot.id] || playerRobot.facing * 90
            }deg)`,
            filter: [
              playerRobot.shieldActive
                ? "drop-shadow(0 0 6px rgba(103,232,249,0.95)) drop-shadow(0 0 14px rgba(34,211,238,0.7))"
                : "",
              playerRobot.drainedSlots ? "grayscale(1)" : "",
            ].filter(Boolean).join(" ") || undefined,
            opacity: playerRobot.drainedSlots ? 0.65 : undefined,
          }}
          data-shield-glow={playerRobot.shieldActive || undefined}
          data-drained={playerRobot.drainedSlots || undefined}
        >
          <span
            data-testid={`pos-robot-${playerRobot.id}`}
            data-position={`[${playerRobot.position.x},${playerRobot.position.y}]`}
            className="hidden"
          />
          <RobotPiece source={playerRobot} color={getColorHex(playerRobot.color)} className="h-full w-full" />
        </div>
      )}
      {enemyRobot && magnetPullRobotId !== enemyRobot.id && !overlayRobotIds?.includes(enemyRobot.id) && (
        <div
          data-testid={`robot-${enemyRobot.id}`}
          className="absolute top-1/2 left-1/2 z-10 w-4/5 h-4/5 transition-all duration-300 ease-in-out"
          style={{
            transform: `translate(-50%, -50%) rotate(${
              robotVisualDegrees[enemyRobot.id] || enemyRobot.facing * 90
            }deg)`,
            filter: [
              enemyRobot.shieldActive
                ? "drop-shadow(0 0 6px rgba(103,232,249,0.95)) drop-shadow(0 0 14px rgba(34,211,238,0.7))"
                : "",
              enemyRobot.drainedSlots ? "grayscale(1)" : "",
            ].filter(Boolean).join(" ") || undefined,
            opacity: enemyRobot.drainedSlots ? 0.65 : undefined,
          }}
          data-shield-glow={enemyRobot.shieldActive || undefined}
          data-drained={enemyRobot.drainedSlots || undefined}
        >
          <span
            data-testid={`pos-robot-${enemyRobot.id}`}
            data-position={`[${enemyRobot.position.x},${enemyRobot.position.y}]`}
            className="hidden"
          />
          <RobotPiece source={enemyRobot} color={getColorHex(enemyRobot.color)} className="h-full w-full" />
        </div>
      )}

      {enemyRobot?.isBot && (
        <span
          data-testid={`bot-nameplate-${enemyRobot.id}`}
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-0 z-30 flex max-w-[180%] -translate-x-1/2 -translate-y-[55%] items-center gap-0.5 whitespace-nowrap rounded-full border border-fuchsia-300/70 bg-slate-950/90 px-1 py-px text-[8px] font-black uppercase leading-none tracking-wide text-slate-100 shadow"
        >
          {`${enemyRobot.name} BOT`}
        </span>
      )}
      {(() => {
        const warp = hazardsOnTile.find((h) => h.type === "WARP");
        const pair = warp ? getWarpPairInfo(allHazards ?? hazardsOnTile, warp) : null;
        return pair ? (
          <span
            aria-hidden="true"
            data-testid="warp-pair-border"
            data-warp-border-style={pair.borderStyle}
            data-player-warp={pair.playerPlaced ? pair.pairLabel : undefined}
            className="pointer-events-none absolute inset-[3%] z-[6] rounded-[8%]"
            style={{
              borderColor: pair.color,
              borderStyle: pair.borderStyle,
              borderWidth: pair.playerPlaced ? 4 : pair.borderStyle === "double" ? 4 : 2,
              boxShadow: pair.playerPlaced
                ? `inset 0 0 0 2px rgba(2,6,23,0.85), inset 0 0 0 4px ${pair.color}, 0 0 6px ${pair.color}88`
                : `inset 0 0 0 1px rgba(2,6,23,0.55), 0 0 4px ${pair.color}66`,
            }}
          >
            {pair.playerPlaced && (
              <span
                aria-hidden="true"
                data-testid="player-warp-badge"
                className="absolute -top-[7%] -right-[7%] flex h-[34%] min-w-[34%] items-center justify-center rounded-full px-[2px] text-[8px] font-black leading-none text-slate-950"
                style={{ backgroundColor: pair.color }}
              >
                {pair.pairLabel?.[0]}{pair.ownerName ? `·${pair.ownerName[0].toUpperCase()}` : ""}
              </span>
            )}
          </span>
        ) : null;
      })()}
      {hasMine && (
        // Placer marker: only the owner ever sees this. Hollow
        // amber while inactive under the placer, solid red once armed.
        <div data-testid="mine" data-mine-armed={mineArmed ? "true" : "false"} aria-hidden="true"
          className={`absolute bottom-[6%] right-[6%] z-20 flex h-[30%] w-[30%] items-center justify-center rounded-full border-2 ${
            mineArmed
              ? "bg-red-500 border-red-200 shadow-[0_0_8px_rgba(239,68,68,0.9)] motion-safe:animate-pulse"
              : "bg-amber-400/30 border-amber-300"
          }`}>
          <span className={`h-[38%] w-[38%] rounded-full ${mineArmed ? "bg-red-100" : "bg-amber-200"}`} />
        </div>
      )}
      {hasBullet && (
        <div data-testid="bullet-tile" aria-hidden="true"
          className="absolute top-1/2 left-1/2 z-20 h-[52%] w-[30%] bg-amber-300 shadow-[0_0_10px_rgba(252,211,77,0.95)]"
          style={{
            borderRadius: "50% 50% 14% 14% / 42% 42% 10% 10%",
            transform: `translate(-50%, -50%) rotate(${(bulletDirection ?? 0) * 90}deg)`,
          }} />
      )}
      {speechText && (
        <div aria-hidden="true" data-testid="bot-speech-bubble" className="absolute bottom-full left-1/2 z-[60] mb-1 w-40 -translate-x-1/2 pointer-events-none rounded-lg bg-white px-2 py-1 text-center text-[11px] font-bold leading-tight text-slate-900 shadow-lg motion-safe:animate-in motion-safe:fade-in">
          {speechText}
          <div className="absolute left-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-white" />
        </div>
      )}
      {coinEffects.map(
        (effect) =>
          isSamePos(effect.pos, pos) && (
            effect.kind === "loss" ? (
              <div
                key={effect.id}
                data-testid="coin-loss-effect"
                aria-hidden="true"
                className="coin-loss-effect absolute left-1/2 top-1/2 z-50 flex h-[56%] w-[56%] items-center justify-center pointer-events-none"
              >
                <span className="relative block h-full w-full opacity-80 grayscale">
                  <CoinIcon still />
                </span>
                <span className="absolute -right-1 -top-1 rounded bg-red-600 px-1 text-[10px] font-black leading-tight text-white">-1</span>
              </div>
            ) : (
              <div
                key={effect.id}
                data-testid="coin-collect-effect"
                aria-hidden="true"
                className="coin-collect-effect absolute left-1/2 top-1/2 z-50 h-[56%] w-[56%] pointer-events-none drop-shadow-[0_0_10px_rgba(253,224,71,0.8)]"
              >
                <CoinIcon still />
              </div>
            )
          )
      )}

      {activeTile &&
        isSamePos(activeTile, pos) &&
        (() => {
          const person = isPlayer ? playerRobot : enemyRobot;
          type Page = { label: string; body: React.ReactNode };
          const pages: Page[] = [];
          if (person) {
            pages.push({
              label: person.name,
              body: (
                <div className="flex flex-col items-center gap-1">
                  <div className="flex items-center gap-2">
                    <UserAvatar username={person.name} avatarUrl={person.avatarUrl} patternPreset={person.patternPreset} robotShape={person.robotShape} patternScale={person.patternScale} patternBg={person.patternBg} patternFg={person.patternFg} color={person.color} sizeClass="h-7 w-7" />
                    {portalMode ? (
                      <span className="font-black uppercase">{person.name}</span>
                    ) : (
                      <span onClick={(e) => e.stopPropagation()}><ProfileLink username={person.name} className="font-black uppercase" /></span>
                    )}
                    <PlayerTags isBot={person.isBot} name={person.name} />
                  </div>
                  <span className="flex items-center gap-1 font-bold text-yellow-300">
                    <Coins size={12} aria-hidden="true" /> {person.coins} coin{person.coins === 1 ? "" : "s"}
                  </span>
                  {person.drainedSlots ? (
                    <span data-testid="drained-badge" className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-slate-200 border border-slate-500">
                      -{person.drainedSlots} slot{person.drainedSlots > 1 ? "s" : ""} (blast drained)
                    </span>
                  ) : null}
                </div>
              ),
            });
          }
          if (hasBullet) pages.push({ label: "Bullet", body: "BULLET: Running into it costs 1 coin only; it never pushes a robit (shield blocks the coin loss). It advances one tile each round and pushes other bullets it runs into, which keep their own direction." });
          if (hasMine) pages.push({ label: "Your hidden mine", body: mineArmed ? "YOUR HIDDEN MINE (armed): Only you see this marker. The next robit to land here, including you, loses 1 coin and the mine is spent (shield blocks). The explosion reveals the tile." : "YOUR HIDDEN MINE (inactive): Only you see this marker. It arms permanently when you leave this tile; after that it can trigger on anyone, including you." });
          if (isWall) pages.push({ label: "Wall", body: "WALL: Blocks movement." });
          for (const h of hazardsOnTile) {
            pages.push({ label: h.type, body: getTileDescription(pos, false, false, h, turnSequencing, turnCount, allHazards ?? hazardsOnTile) });
          }
          if (isCoin && !isWall) pages.push({ label: "Coin", body: "COIN: Collect for points." });
          if (pages.length === 0) pages.push({ label: "Clear", body: "CLEAR: Safe to move." });
          const page = Math.min(Math.max(calloutPage, 0), pages.length - 1);
          const advance = () => { if (page >= pages.length - 1) onTileClick(pos); else setCalloutPage(page + 1); };
          const retreat = () => { if (page <= 0) onTileClick(pos); else setCalloutPage(page - 1); };
          if (!calloutAnchor) return null;
          return createPortal(
            <div
              data-testid="tile-callout"
              data-tutorial-target={`tile-${x}-${y}`}
              className="fixed z-[75] rounded border border-cyan-500/50 bg-slate-900/95 text-center font-bold text-cyan-100 shadow-[0_0_10px_rgba(0,0,0,0.8)] backdrop-blur-md pointer-events-auto cursor-pointer"
              style={{
                left: calloutAnchor.left,
                top: calloutAnchor.top,
                width: calloutAnchor.width,
                fontSize: calloutAnchor.fontSize,
                padding: Math.max(6, calloutAnchor.fontSize * 0.66),
                transform: calloutAnchor.below ? undefined : "translateY(-100%)",
                overflow: "visible",
              }}
              role="group"
              aria-label={`Tile details, ${page + 1} of ${pages.length}: ${pages[page].label}. Activate to ${page >= pages.length - 1 ? "close" : "see next"}.`}
              onClick={(e) => { e.stopPropagation(); advance(); }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <div>{pages[page].body}</div>
              {pages.length > 1 && (
                <div className="mt-1 flex items-center justify-between gap-2" onClick={(e) => e.stopPropagation()}>
                  <button type="button" aria-label="Previous tile element" onClick={(e) => { e.stopPropagation(); retreat(); }} onPointerDown={(e) => e.stopPropagation()} className="rounded p-1 hover:bg-slate-700">
                    <ChevronLeft size={14} aria-hidden="true" />
                  </button>
                  <span aria-hidden="true" className="text-[10px] font-bold">{page + 1}/{pages.length}</span>
                  <button type="button" aria-label="Next tile element" onClick={(e) => { e.stopPropagation(); advance(); }} onPointerDown={(e) => e.stopPropagation()} className="rounded p-1 hover:bg-slate-700">
                    <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </div>
              )}
              <div
                aria-hidden="true"
                data-testid="tile-callout-arrow"
                className="absolute h-0 w-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent"
                style={{
                  left: calloutAnchor.arrowLeft - 6,
                  ...(calloutAnchor.below
                    ? { bottom: "100%", borderBottom: "6px solid rgba(6,182,212,0.5)" }
                    : { top: "100%", borderTop: "6px solid rgba(6,182,212,0.5)" }),
                }}
              />
            </div>,
            document.body
          );
        })()}
    </div>
  );
};
