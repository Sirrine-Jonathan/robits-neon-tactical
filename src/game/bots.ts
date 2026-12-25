import { BOT_CONFIGS } from "./constants";
import type { BotPersonality } from "../types";

/**
 * Arcade bot identities: personality and robot appearance are fixed
 * per bot so the board, score bar, tile callout, and bot profile
 * page all show the same robot. Personalities cycle hunter /
 * defender / balanced in bot order, matching the arcade AI.
 */
export interface BotProfile {
  name: string;
  color: string;
  personality: BotPersonality;
  personalityLabel: string;
  riskAppetite: string;
  specialMoveAversion: string;
  playStyle: string;
  robotShape: string;
  patternPreset: string;
  patternBg: string;
  patternFg: string;
  patternScale: number;
}

const PERSONALITIES: BotPersonality[] = ["hunter", "defender", "balanced"];
const SHAPES = ["dart", "bulwark", "arrow"];
const PRESETS = [
  "hazard-stripes", "waves", "diamonds", "circuit-dots", "checkerboard",
  "stars", "zigzag", "rings", "bolts",
];

const PERSONALITY_INFO: Record<BotPersonality, {
  label: string; risk: string; aversion: string; style: string;
}> = {
  hunter: {
    label: "Offensive hunter",
    risk: "High. Chases coin leaders and near-winners, and will cross hazards to close distance.",
    aversion: "Low. Uses Laser and offensive cards (Shoot, Blast) eagerly and rarely saves them.",
    style: "Targets the leader, pressures whoever is closest to winning, and trades safety for coin swings.",
  },
  defender: {
    label: "Defensive guardian",
    risk: "Low. Avoids hazards and contested tiles, preferring safe coin routes.",
    aversion: "High for offense. Favors Shield and Mine, and only attacks when cornered or clearly ahead.",
    style: "Non-antagonistic: collects coins quietly, shields when threatened or leading, and lets others fight.",
  },
  balanced: {
    label: "Balanced tactician",
    risk: "Medium. Weighs coin gain against hazard and hit risk each turn.",
    aversion: "Moderate. Uses Laser and whichever cards fit the board, defensive or offensive.",
    style: "Mixes coin routing with opportunistic pressure on leaders when the payoff is clear.",
  },
};

export const BOT_PROFILES: BotProfile[] = BOT_CONFIGS.map((config, i) => {
  const personality = PERSONALITIES[i % PERSONALITIES.length];
  const info = PERSONALITY_INFO[personality];
  return {
    name: config.name,
    color: config.color,
    personality,
    personalityLabel: info.label,
    riskAppetite: info.risk,
    specialMoveAversion: info.aversion,
    playStyle: info.style,
    robotShape: SHAPES[i % SHAPES.length],
    patternPreset: PRESETS[i % PRESETS.length],
    patternBg: "#0f172a",
    patternFg: "#f8fafc",
    patternScale: 0,
  };
});

const byName = new Map(BOT_PROFILES.map((b) => [b.name.toUpperCase(), b]));

export const isBotName = (name: string | null | undefined): boolean =>
  !!name && byName.has(name.toUpperCase());

export const getBotProfile = (name: string | null | undefined): BotProfile | null =>
  name ? byName.get(name.toUpperCase()) ?? null : null;
