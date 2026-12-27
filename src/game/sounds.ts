/**
 * Procedural WebAudio feedback for Robits. No assets, no downloads:
 * every hazard, every special, and every move execution gets its
 * own short synthesized
 * recipe (oscillator sweeps and filtered noise), so players can tell
 * what just happened by ear as well as by eye.
 *
 * Volume is deliberately reduced: per-sound gains peak well below
 * the old hand-rolled coin/effect levels, and a master gain defaults
 * to DEFAULT_SOUND_VOLUME. Players can mute or change the volume in
 * Profile > Settings > Sound; both persist per device.
 *
 * Browsers only allow audio after a user gesture, so failures are
 * silent and playback never blocks on sound.
 */

export const SOUND_MUTED_STORAGE_KEY = "robits_sound_muted";
/** Fired on window whenever mute/volume changes, so every mounted
 * control (arena toggle, profile settings) stays in sync. */
export const SOUND_SETTINGS_EVENT = "robits:sound-settings";

function announceSoundSettings(): void {
  try {
    window.dispatchEvent(new Event(SOUND_SETTINGS_EVENT));
  } catch {
    /* non-browser context */
  }
}
export const SOUND_VOLUME_STORAGE_KEY = "robits_sound_volume";

/** Master volume when the player has never touched the slider. */
export const DEFAULT_SOUND_VOLUME = 0.35;

export function soundMuted(): boolean {
  try {
    return localStorage.getItem(SOUND_MUTED_STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean): void {
  try {
    localStorage.setItem(SOUND_MUTED_STORAGE_KEY, muted ? "on" : "off");
  } catch {
    /* storage unavailable; mute still applies via the master gain */
  }
  applyMasterGain();
  announceSoundSettings();
}

/** Master volume, 0..1. Corrupt or missing values fall back reduced. */
export function soundVolume(): number {
  try {
    const raw = localStorage.getItem(SOUND_VOLUME_STORAGE_KEY);
    if (raw === null) return DEFAULT_SOUND_VOLUME;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_SOUND_VOLUME;
    return Math.min(1, Math.max(0, parsed));
  } catch {
    return DEFAULT_SOUND_VOLUME;
  }
}

export function setSoundVolume(volume: number): void {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : DEFAULT_SOUND_VOLUME));
  try {
    localStorage.setItem(SOUND_VOLUME_STORAGE_KEY, String(clamped));
  } catch {
    /* storage unavailable; volume still applies via the master gain */
  }
  applyMasterGain();
  announceSoundSettings();
}

/**
 * One sound per hazard, per special, and per move execution, plus
 * the closely related outcomes a player needs to distinguish (a
 * shield blocking, a mine being placed vs exploding, a bullet
 * travelling vs hitting, a move blocked vs a move that lands).
 */
export type EffectSound =
  // Move execution (kept quietest: these fire constantly)
  | "moveForward"
  | "moveBlocked"
  | "wallHit"
  | "turnLeft"
  | "turnRight"
  | "stay"
  | "skipped"
  // Special moves
  | "specialDenied"
  | "shoot"
  | "bulletAdvance"
  | "bulletHit"
  | "bulletStop"
  | "shield"
  | "shieldBlock"
  | "blast"
  | "minePlace"
  | "mineHit"
  | "laser"
  // Hazards
  | "conveyor"
  | "conveyorBlocked"
  | "rotatorCw"
  | "rotatorCcw"
  | "warp"
  | "warpBlocked"
  | "slick"
  | "slickBlocked"
  | "magnet"
  | "magnetBlocked"
  | "coinSpawner"
  | "shock"
  | "lightningReroll"
  // Coins (spawned by the spawner hazard, collected off the board)
  | "coin";

interface Tone {
  kind: "tone";
  type: OscillatorType;
  fromHz: number;
  toHz: number;
  seconds: number;
  /** Peak gain before the master volume; kept low on purpose. */
  gain: number;
  delay?: number;
}

interface Noise {
  kind: "noise";
  /** Bandpass centre sweep, Hz. */
  fromHz: number;
  toHz: number;
  seconds: number;
  gain: number;
  delay?: number;
}

export type SoundPart = Tone | Noise;

const tone = (
  type: OscillatorType,
  fromHz: number,
  toHz: number,
  seconds: number,
  gain: number,
  delay = 0
): Tone => ({ kind: "tone", type, fromHz, toHz, seconds, gain, delay });

const noise = (
  fromHz: number,
  toHz: number,
  seconds: number,
  gain: number,
  delay = 0
): Noise => ({ kind: "noise", fromHz, toHz, seconds, gain, delay });

/**
 * The recipe table. Every entry is distinct in waveform, pitch
 * contour, or rhythm so no two hazards/specials/moves sound alike; the
 * unit tests pin that uniqueness and the reduced gain ceiling.
 */
export const SOUND_RECIPES: Record<EffectSound, SoundPart[]> = {
  // --- Move execution: soft servo/step ticks, mirrored turns ---
  moveForward: [noise(700, 420, 0.07, 0.02), tone("triangle", 330, 262, 0.08, 0.028)],
  moveBlocked: [tone("sine", 130, 82, 0.11, 0.045), noise(300, 180, 0.08, 0.025)],
  // Wall bump: hard metallic thud, clearly louder/sharper than a robot block.
  wallHit: [noise(1400, 240, 0.09, 0.075), tone("square", 180, 72, 0.16, 0.07), tone("triangle", 720, 360, 0.07, 0.035, 0.015)],
  turnLeft: [tone("triangle", 494, 370, 0.11, 0.032), tone("sine", 740, 554, 0.09, 0.018, 0.04)],
  turnRight: [tone("triangle", 370, 494, 0.11, 0.032), tone("sine", 554, 740, 0.09, 0.018, 0.04)],
  stay: [tone("sine", 220, 220, 0.14, 0.025)],
  skipped: [tone("triangle", 392, 196, 0.16, 0.03), tone("triangle", 294, 147, 0.14, 0.022, 0.09)],
  specialDenied: [tone("sawtooth", 185, 185, 0.09, 0.03), tone("sawtooth", 174, 174, 0.11, 0.03, 0.12)],

  // --- Special moves ---
  shoot: [noise(2400, 700, 0.09, 0.05), tone("square", 880, 220, 0.1, 0.045)],
  bulletAdvance: [tone("sine", 1320, 1180, 0.06, 0.025)],
  bulletHit: [tone("square", 520, 140, 0.13, 0.06), tone("triangle", 1040, 300, 0.09, 0.04)],
  bulletStop: [tone("triangle", 240, 120, 0.09, 0.04)],
  shield: [tone("sine", 440, 660, 0.16, 0.05), tone("sine", 660, 880, 0.16, 0.035, 0.07)],
  shieldBlock: [tone("triangle", 980, 980, 0.07, 0.05), tone("triangle", 1470, 1310, 0.12, 0.045, 0.06)],
  blast: [noise(900, 160, 0.28, 0.07), tone("sine", 220, 55, 0.3, 0.07)],
  minePlace: [tone("sine", 392, 392, 0.06, 0.04), tone("sine", 587, 587, 0.06, 0.04, 0.09)],
  mineHit: [noise(600, 90, 0.38, 0.08), tone("sine", 160, 42, 0.42, 0.09), tone("triangle", 320, 80, 0.3, 0.045)],
  laser: [tone("sawtooth", 1500, 180, 0.22, 0.05), tone("square", 3000, 360, 0.18, 0.02)],

  // --- Hazards ---
  conveyor: [noise(500, 900, 0.18, 0.035), tone("triangle", 196, 262, 0.18, 0.04)],
  conveyorBlocked: [tone("square", 147, 110, 0.12, 0.045), tone("square", 147, 110, 0.12, 0.04, 0.14)],
  rotatorCw: [tone("triangle", 523, 784, 0.14, 0.05), tone("triangle", 784, 1047, 0.12, 0.04, 0.1)],
  rotatorCcw: [tone("triangle", 1047, 784, 0.14, 0.05), tone("triangle", 784, 523, 0.12, 0.04, 0.1)],
  warp: [tone("sine", 300, 1200, 0.24, 0.055), tone("sine", 1200, 300, 0.18, 0.04, 0.2)],
  warpBlocked: [tone("sine", 300, 620, 0.12, 0.045), tone("sine", 620, 240, 0.14, 0.045, 0.11)],
  // Oil slip: slide-whistle fall then wobble, with a wet noise sweep.
  slick: [noise(2400, 420, 0.42, 0.055), tone("sine", 1150, 380, 0.3, 0.06), tone("sine", 380, 620, 0.14, 0.045, 0.28)],
  slickBlocked: [noise(900, 300, 0.12, 0.035), tone("sine", 350, 220, 0.12, 0.035)],
  // Magnet pull: rising hum accelerating into a metallic clunk as it grabs.
  magnet: [tone("sawtooth", 82, 247, 0.28, 0.045), tone("sine", 164, 494, 0.28, 0.055), noise(1800, 500, 0.08, 0.065, 0.26), tone("square", 220, 110, 0.12, 0.06, 0.26)],
  magnetBlocked: [tone("sine", 174, 233, 0.1, 0.05), tone("sine", 233, 155, 0.12, 0.045, 0.09)],
  coinSpawner: [tone("triangle", 988, 1319, 0.1, 0.045), tone("triangle", 1319, 1760, 0.12, 0.04, 0.08)],
  shock: [noise(3200, 900, 0.16, 0.06), tone("sawtooth", 1245, 622, 0.16, 0.04), tone("sawtooth", 932, 466, 0.14, 0.035, 0.1)],
  lightningReroll: [noise(2600, 1400, 0.1, 0.035), tone("sawtooth", 880, 1320, 0.12, 0.03, 0.05)],

  coin: [tone("sine", 800, 1200, 0.12, 0.05), tone("sine", 1600, 1600, 0.16, 0.035, 0.07)],
};

interface SnapshotLike {
  commandType?: string;
  reason?: string;
  effect?: {
    kind?: string;
    hitIds?: string[];
    blockedIds?: string[];
    mineAction?: string;
    pushBlocked?: boolean;
    pushedIds?: string[];
  } | null;
}

/**
 * Map one execution snapshot to its sound, or null only for steps
 * with nothing to announce (the INITIAL snapshot, a failed mine
 * placement that must not leak a hidden mine). Pure and exported
 * so coverage of every hazard, special, and move execution is
 * unit-testable without an AudioContext.
 */
export function soundForSnapshot(snapshot: SnapshotLike): EffectSound | null {
  const reason = snapshot.reason ?? "";
  const effect = snapshot.effect;
  if (effect?.kind) {
    const hit = (effect.hitIds?.length ?? 0) > 0;
    const blocked = (effect.blockedIds?.length ?? 0) > 0;
    switch (effect.kind) {
      case "SHOOT":
        return "shoot";
      case "SHIELD":
        return "shield";
      case "BLAST":
        return blocked && !hit ? "shieldBlock" : "blast";
      case "LASER":
        return "laser";
      case "MINE":
        if (effect.mineAction === "placed") return "minePlace";
        if (effect.mineAction === "exploded") return "mineHit";
        if (effect.mineAction === "blocked") return "shieldBlock";
        return null; // failed placement stays quiet (and leaks nothing)
      case "BULLET":
        if (hit) return "bulletHit";
        if (blocked) return "shieldBlock";
        if (effect.pushBlocked) return "bulletStop";
        return /stopped/i.test(reason) ? "bulletStop" : "bulletAdvance";
      case "MAGNET":
        return "magnet";
      case "COIN_PULL":
        return "coin";
      case "LIGHTNING":
        return "lightningReroll";
      default:
        break;
    }
  }

  switch (snapshot.commandType) {
    case "CONVEYOR":
      return /slide/i.test(reason) ? "conveyor" : /wall/i.test(reason) ? "wallHit" : "conveyorBlocked";
    case "SLICK":
      return /oil slide$/i.test(reason.trim()) ? "slick" : /wall/i.test(reason) ? "wallHit" : "slickBlocked";
    case "WARP":
      return /teleported/i.test(reason) ? "warp" : "warpBlocked";
    case "ROTATOR":
    case "INSTANT_ROTATOR":
      return /ccw|counter/i.test(reason) ? "rotatorCcw" : "rotatorCw";
    case "INSTANT_ROTATOR_CW":
      return "rotatorCw";
    case "INSTANT_ROTATOR_CCW":
      return "rotatorCcw";
    case "MAGNET":
      return /blocked/i.test(reason) ? "magnetBlocked" : "magnet";
    case "LIGHTNING":
    case "SHOCK":
      return "shock";
    case "SPAWN":
    case "COIN_SPAWNER":
      return "coinSpawner";
    case "COIN":
      return "coin";
    // Move execution. processRobotMove reports forward moves (and
    // their blocks) as "MOVE"; turns/stay carry their command type.
    case "MOVE":
    case "MOVE_FORWARD":
    case "MOVE_BACKWARD":
      return /blocked by (wall|board edge)/i.test(reason) ? "wallHit" : /blocked/i.test(reason) ? "moveBlocked" : "moveForward";
    case "TURN_LEFT":
      return "turnLeft";
    case "TURN_RIGHT":
      return "turnRight";
    case "CARD_U_TURN":
      return /U-Turn/i.test(reason) ? "turnRight" : null;
    case "CARD_DOUBLE_FORWARD":
    case "CARD_FORWARD_3":
    case "CARD_MAGNET_PULL":
    case "CARD_WARP_ALPHA":
    case "CARD_WARP_BETA":
    case "CARD_WARP_GAMMA":
    case "CARD_SIDESTEP_LEFT":
    case "CARD_SIDESTEP_RIGHT":
    case "CARD_BACKSTEP":
    case "CARD_BACKWARD":
    case "CARD_SHOOT":
    case "CARD_SHIELD":
    case "CARD_BLAST":
    case "CARD_MINE":
    case "CARD_LASER":
      return null; // step snapshots carry the move sound
    case "STAY":
      return "stay";
    case "SKIP":
      return "skipped";
    // A special that is not enabled in this game has no effect
    // payload; it still executed (and did nothing), so say so.
    case "SHOOT":
    case "SHIELD":
    case "BLAST":
    case "MINE":
    case "LASER":
      return /not enabled/i.test(reason) ? "specialDenied" : null;
    default:
      return null;
  }
}

let sharedCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;

function applyMasterGain(): void {
  if (!sharedCtx || !masterGain) return;
  try {
    masterGain.gain.setValueAtTime(
      soundMuted() ? 0 : soundVolume(),
      sharedCtx.currentTime
    );
  } catch {
    /* audio is best-effort feedback */
  }
}

function audioGraph(): { ctx: AudioContext; out: GainNode } | null {
  try {
    if (!sharedCtx || !masterGain) {
      const Ctor = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctor) return null;
      sharedCtx = new Ctor();
      masterGain = sharedCtx.createGain();
      masterGain.connect(sharedCtx.destination);
      applyMasterGain();
    }
    if (sharedCtx.state === "suspended") void sharedCtx.resume();
    return { ctx: sharedCtx, out: masterGain };
  } catch {
    return null;
  }
}

function playPart(ctx: AudioContext, out: GainNode, part: SoundPart): void {
  const start = ctx.currentTime + (part.delay ?? 0);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(part.gain, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + part.seconds);
  gain.connect(out);

  if (part.kind === "tone") {
    const osc = ctx.createOscillator();
    osc.type = part.type;
    osc.frequency.setValueAtTime(Math.max(1, part.fromHz), start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, part.toHz), start + part.seconds);
    osc.connect(gain);
    osc.start(start);
    osc.stop(start + part.seconds);
    return;
  }

  // Filtered noise burst: explosions, belts, oil, crackle.
  const frames = Math.max(1, Math.floor(ctx.sampleRate * part.seconds));
  const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 0.9;
  filter.frequency.setValueAtTime(Math.max(1, part.fromHz), start);
  filter.frequency.exponentialRampToValueAtTime(Math.max(1, part.toHz), start + part.seconds);
  source.connect(filter);
  filter.connect(gain);
  source.start(start);
  source.stop(start + part.seconds);
}

export function playEffectSound(kind: EffectSound): void {
  if (soundMuted() || soundVolume() <= 0) return;
  const graph = audioGraph();
  if (!graph) return;
  try {
    for (const part of SOUND_RECIPES[kind]) playPart(graph.ctx, graph.out, part);
  } catch {
    /* audio is best-effort feedback */
  }
}

/** Sound for inspecting a hazard tile (click/keyboard select). */
export function soundForHazard(type: string): EffectSound | null {
  switch (type) {
    case "CONVEYOR": return "conveyor";
    case "SLICK": return "slick";
    case "WARP": return "warp";
    case "MAGNET": return "magnet";
    case "SHOCK": return "shock";
    case "COIN_SPAWNER": return "coinSpawner";
    case "INSTANT_ROTATOR_CW": return "rotatorCw";
    case "INSTANT_ROTATOR_CCW": return "rotatorCcw";
    default: return null;
  }
}

export function playHazardSound(type: string): void {
  const kind = soundForHazard(type);
  if (kind) playEffectSound(kind);
}

/** Play the sound for one execution snapshot, if it has one. */
export function playSnapshotSound(snapshot: SnapshotLike): void {
  const kind = soundForSnapshot(snapshot);
  if (kind) playEffectSound(kind);
}
