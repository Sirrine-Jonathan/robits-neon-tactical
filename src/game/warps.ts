import { Hazard, Position } from "../types";

export interface WarpPairInfo {
  pairIndex: number;
  color: string;
  colorName: string;
  borderStyle: "solid" | "dashed" | "dotted" | "double";
  destination: Position;
  /** Card-placed endpoint: reserved palette + letter badge, never a board-warp style. */
  playerPlaced?: boolean;
  pairLabel?: string;
  ownerName?: string;
  active?: boolean;
}

/**
 * Reserved styles for player-placed warp endpoints. These colors
 * are not in the board-warp palette below, each pair also gets a
 * distinct border style and a letter badge (A/B/G plus owner
 * initial), so a placed endpoint can never be mistaken for a
 * board warp or for another pair. Mates share the exact style.
 */
export const PLAYER_WARP_STYLES: Record<string, { color: string; colorName: string; borderStyle: WarpPairInfo["borderStyle"]; label: string }> = {
  alpha: { color: "#f8fafc", colorName: "white", borderStyle: "double", label: "Alpha" },
  beta: { color: "#3b82f6", colorName: "blue", borderStyle: "dashed", label: "Beta" },
  gamma: { color: "#a3e635", colorName: "lime", borderStyle: "dotted", label: "Gamma" },
};

const COLORS = ["#22d3ee", "#f472b6", "#facc15", "#4ade80", "#fb923c", "#a78bfa", "#f87171", "#2dd4bf"];
const COLOR_NAMES = ["cyan", "pink", "yellow", "green", "orange", "purple", "red", "teal"];
const BORDER_STYLES = ["solid", "dashed", "dotted", "double"] as const;
const key = (p: Position) => `${p.x},${p.y}`;
const sortPos = (a: Position, b: Position) => a.y - b.y || a.x - b.x;

/**
 * Deterministic warp pairing. Generated boards carry reciprocal
 * targetPos pairs; legacy even-count boards without targets pair
 * the farthest-apart warps first so like colors are spread across
 * the board instead of landing near each other. Odd/unpaired
 * boards return null so resolution keeps the existing fallback.
 */
export function getWarpPairInfo(hazards: Hazard[], hazard: Hazard): WarpPairInfo | null {
  if (hazard.type !== "WARP") return null;
  if (hazard.warpPairId) {
    // Card-placed endpoint: reserved style even while inert, so
    // the first endpoint already reads as its pair.
    const style = PLAYER_WARP_STYLES[hazard.warpPairId] ?? PLAYER_WARP_STYLES.alpha;
    const mate = hazards.find(
      (h) => h.type === "WARP" && h.warpPairId === hazard.warpPairId &&
        h.warpOwnerId === hazard.warpOwnerId && h.warpActive &&
        key(h.pos) !== key(hazard.pos)
    );
    return {
      pairIndex: ["alpha", "beta", "gamma"].indexOf(hazard.warpPairId),
      color: style.color,
      colorName: style.colorName,
      borderStyle: style.borderStyle,
      destination: mate ? { ...mate.pos } : { ...hazard.pos },
      playerPlaced: true,
      pairLabel: style.label,
      ownerName: hazard.warpOwnerName,
      active: !!mate,
    };
  }
  const warps = hazards.filter((h) => h.type === "WARP" && !h.warpPairId);
  const pairs = new Map<string, [Hazard, Hazard]>();
  for (const warp of warps) {
    if (!warp.targetPos) continue;
    const target = warps.find((h) => key(h.pos) === key(warp.targetPos!));
    if (!target || key(warp.targetPos!) === key(warp.pos)) continue;
    const ordered = [warp, target].sort((a, b) => sortPos(a.pos, b.pos)) as [Hazard, Hazard];
    pairs.set(ordered.map((h) => key(h.pos)).join("|"), ordered);
  }
  if (pairs.size === 0) {
    if (warps.length % 2 !== 0) return null;
    // Greedy farthest-first matching: repeatedly pair the two
    // unpaired warps with the greatest Manhattan distance (ties
    // broken in reading order for determinism). This spreads
    // each color/label across the board on legacy boards that
    // were generated before reciprocal targets were recorded.
    const unpaired = [...warps].sort((a, b) => sortPos(a.pos, b.pos));
    while (unpaired.length > 1) {
      let bestI = 0;
      let bestJ = 1;
      let bestDistance = -1;
      for (let i = 0; i < unpaired.length; i++) {
        for (let j = i + 1; j < unpaired.length; j++) {
          const distance =
            Math.abs(unpaired[i].pos.x - unpaired[j].pos.x) +
            Math.abs(unpaired[i].pos.y - unpaired[j].pos.y);
          if (distance > bestDistance) {
            bestDistance = distance;
            bestI = i;
            bestJ = j;
          }
        }
      }
      const pair = [unpaired[bestI], unpaired[bestJ]].sort((a, b) =>
        sortPos(a.pos, b.pos)
      ) as [Hazard, Hazard];
      pairs.set(pair.map((h) => key(h.pos)).join("|"), pair);
      unpaired.splice(bestJ, 1);
      unpaired.splice(bestI, 1);
    }
  }
  const orderedPairs = [...pairs.entries()].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
  const pairIndex = orderedPairs.findIndex(([, pair]) => pair.some((h) => key(h.pos) === key(hazard.pos)));
  if (pairIndex < 0) return null;
  const pair = orderedPairs[pairIndex][1];
  const destination = pair.find((h) => key(h.pos) !== key(hazard.pos))!.pos;
  return {
    pairIndex,
    color: COLORS[pairIndex % COLORS.length],
    colorName: COLOR_NAMES[pairIndex % COLOR_NAMES.length],
    borderStyle: BORDER_STYLES[pairIndex % BORDER_STYLES.length],
    destination: { ...destination },
  };
}
