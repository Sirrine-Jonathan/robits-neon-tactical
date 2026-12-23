import {
  ChallengeRecordView,
  challengeAltText,
  challengeTitle,
} from "./challenge";
import { getColorHex } from "./utils";

/**
 * Server-rendered share card (1200x630 SVG) for challenge links.
 *
 * The board is drawn from the stored final-match snapshot: the same
 * walls, coins, hazards, robit positions, colors, and facing the
 * landing page renders through the real BoardGrid component. Coin
 * and tile colors match BoardTile/CoinIcon exactly; hazards carry
 * text labels rather than invented icons. A Netlify function has no
 * browser to screenshot BoardGrid's DOM, so this SVG is the honest
 * server-side rendering of that same board state, and the landing
 * page itself always uses BoardGrid.
 */

const esc = (value: unknown): string =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const HAZARD_FILL: Record<string, string> = {
  CONVEYOR: "#26355c",
  INSTANT_ROTATOR_CW: "#312e81",
  INSTANT_ROTATOR_CCW: "#312e81",
  INSTANT_ROTATOR: "#312e81",
  WARP: "#4a044e",
  SLICK: "#164e63",
  MAGNET: "#500724",
  COIN_SPAWNER: "#3f3f46",
  SHOCK: "#713f12",
};
const HAZARD_LABEL: Record<string, string> = {
  CONVEYOR: "BELT",
  INSTANT_ROTATOR_CW: "ROTATE",
  INSTANT_ROTATOR_CCW: "ROTATE",
  INSTANT_ROTATOR: "ROTATE",
  WARP: "WARP",
  SLICK: "SLICK",
  MAGNET: "MAGNET",
  COIN_SPAWNER: "SPAWNER",
  SHOCK: "LIGHTNING",
};

export function challengeCardSvg(
  challenge: Pick<ChallengeRecordView, "kind" | "snapshot">
): string {
  const { snapshot } = challenge;
  const battle = snapshot.battle;
  const gridSize = battle.gridSize || 12;
  const boardX = 48;
  const boardY = 48;
  const boardSize = 534;
  const tile = boardSize / gridSize;
  const key = (x: number, y: number) => `${x},${y}`;
  const walls = new Set((battle.walls ?? []).map((w) => key(w.x, w.y)));
  const coins = new Set((battle.coins ?? []).map((c) => key(c.x, c.y)));
  const hazardByTile = new Map<string, string>();
  for (const hazard of battle.hazards ?? []) {
    hazardByTile.set(key(hazard.pos.x, hazard.pos.y), String(hazard.type));
  }
  const robots = [battle.playerRobot, ...battle.enemies];

  const tiles: string[] = [];
  for (let y = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      const px = boardX + x * tile;
      const py = boardY + y * tile;
      const hazard = hazardByTile.get(key(x, y));
      const fill = walls.has(key(x, y))
        ? "#334155"
        : hazard
          ? HAZARD_FILL[hazard] ?? "#1e293b"
          : "#020617";
      tiles.push(
        `<rect x="${px.toFixed(1)}" y="${py.toFixed(1)}" width="${tile.toFixed(1)}" height="${tile.toFixed(1)}" fill="${fill}" stroke="#1e293b" stroke-width="1"/>`
      );
      if (hazard && tile >= 26) {
        tiles.push(
          `<text x="${(px + tile / 2).toFixed(1)}" y="${(py + tile - 4).toFixed(1)}" font-family="Arial, sans-serif" font-size="${Math.max(7, tile * 0.2).toFixed(1)}" font-weight="700" fill="#e2e8f0" text-anchor="middle">${esc(HAZARD_LABEL[hazard] ?? hazard)}</text>`
        );
      }
      if (coins.has(key(x, y))) {
        const cx = px + tile / 2;
        const cy = py + tile / 2;
        const r = tile * 0.28;
        // Same coin as CoinIcon: gold disc, darker rim, inner ring.
        tiles.push(
          `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="#facc15" stroke="#8a5a00" stroke-width="1.4"/>` +
            `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * 0.63).toFixed(1)}" fill="#ffdf6b" fill-opacity="0.5" stroke="#fff0b3" stroke-width="1"/>`
        );
      }
    }
  }

  const robotShapes = robots.map((robot) => {
    const cx = boardX + (robot.position.x + 0.5) * tile;
    const cy = boardY + (robot.position.y + 0.5) * tile;
    const r = tile * 0.4;
    const color = getColorHex(robot.color || "cyan");
    const angle = (robot.facing ?? 0) * 90;
    const initial = esc(String(robot.name || "?").slice(0, 1).toUpperCase());
    return (
      `<g transform="rotate(${angle} ${cx.toFixed(1)} ${cy.toFixed(1)})">` +
      `<rect x="${(cx - r).toFixed(1)}" y="${(cy - r).toFixed(1)}" width="${(r * 2).toFixed(1)}" height="${(r * 2).toFixed(1)}" rx="${(r * 0.35).toFixed(1)}" fill="${esc(color)}" stroke="#f8fafc" stroke-width="2"/>` +
      `<path d="M ${cx.toFixed(1)} ${(cy - r * 1.25).toFixed(1)} L ${(cx + r * 0.45).toFixed(1)} ${(cy - r * 0.55).toFixed(1)} L ${(cx - r * 0.45).toFixed(1)} ${(cy - r * 0.55).toFixed(1)} Z" fill="#f8fafc"/>` +
      `</g>` +
      `<text x="${cx.toFixed(1)}" y="${(cy + r * 0.38).toFixed(1)}" font-family="Arial, sans-serif" font-size="${(r * 1.05).toFixed(1)}" font-weight="900" fill="#020617" text-anchor="middle">${initial}</text>`
    );
  });

  const standings = snapshot.standings
    .slice(0, 6)
    .map((standing, i) => {
      const y = 250 + i * 44;
      const bot = standing.isBot ? " (bot)" : "";
      return (
        `<text x="640" y="${y}" font-family="Arial, sans-serif" font-size="30" font-weight="700" fill="#e2e8f0">${i + 1}. ${esc(standing.name)}${bot}</text>` +
        `<text x="1140" y="${y}" font-family="Arial, sans-serif" font-size="30" font-weight="900" fill="#22d3ee" text-anchor="end">${standing.coins} coins</text>`
      );
    })
    .join("");

  const headline =
    challenge.kind === "arcade"
      ? `BEAT ${snapshot.targetScore} COINS`
      : "ACCEPT THE CHALLENGE";
  const subline = `${snapshot.challengerName}${snapshot.challengerIsBot ? " (bot)" : ""} · ${snapshot.winnerName} won in ${snapshot.turns} turns`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${esc(challengeAltText(challenge))}">
<title>${esc(challengeTitle(challenge))}</title>
<desc>${esc(challengeAltText(challenge))}</desc>
<rect width="1200" height="630" fill="#020617"/>
<rect x="${boardX - 6}" y="${boardY - 6}" width="${boardSize + 12}" height="${boardSize + 12}" fill="none" stroke="#155e75" stroke-width="3"/>
${tiles.join("\n")}
${robotShapes.join("\n")}
<text x="640" y="110" font-family="Arial, sans-serif" font-size="54" font-weight="900" fill="#f0abfc">ROBITS</text>
<text x="640" y="168" font-family="Arial, sans-serif" font-size="40" font-weight="900" fill="#f8fafc">${esc(headline)}</text>
<text x="640" y="210" font-family="Arial, sans-serif" font-size="25" fill="#94a3b8">${esc(subline)}</text>
${standings}
<text x="640" y="575" font-family="Arial, sans-serif" font-size="23" fill="#94a3b8">${esc(snapshot.setupLine)}</text>
</svg>`;
}

/** Inject per-challenge OG/Twitter metadata into the SPA shell. */
export function injectChallengeMeta(
  html: string,
  challenge: Pick<ChallengeRecordView, "id" | "kind" | "snapshot">,
  origin: string
): string {
  const title = challengeTitle(challenge);
  const description = `${challenge.snapshot.setupLine}. ${challenge.snapshot.winnerName} won in ${challenge.snapshot.turns} turns.`;
  const url = `${origin}/challenge/${challenge.id}`;
  const image = `${origin}/challenge/${challenge.id}/card.svg`;
  const alt = challengeAltText(challenge);
  const tags = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:image" content="${esc(image)}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${esc(alt)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:url" content="${esc(url)}">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(image)}">`,
    `<meta name="twitter:image:alt" content="${esc(alt)}">`,
  ].join("\n    ");
  // Drop the generic shell title/meta that the challenge tags replace.
  const stripped = html
    .replace(/<title>[\s\S]*?<\/title>/i, "")
    .replace(/<meta\s+name="description"[^>]*>/gi, "")
    .replace(/<meta\s+property="og:[^"]*"[^>]*>/gi, "")
    .replace(/<meta\s+(?:name|property)="twitter:[^"]*"[^>]*>/gi, "")
    .replace(/<link\s+rel="canonical"[^>]*>/gi, "");
  return stripped.replace(/<\/head>/i, `    ${tags}\n</head>`);
}
