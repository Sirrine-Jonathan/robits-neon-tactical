/**
 * Tiny WebAudio synth for special-move feedback. No assets, no
 * downloads; each effect is a short oscillator sweep. Browsers only
 * allow audio after a user gesture, so failures are silent.
 */
export type EffectSound = "bulletHit" | "mineHit" | "laser" | "blast";

let sharedCtx: AudioContext | null = null;

function audioContext(): AudioContext | null {
  try {
    if (!sharedCtx) {
      const Ctor = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctor) return null;
      sharedCtx = new Ctor();
    }
    if (sharedCtx.state === "suspended") void sharedCtx.resume();
    return sharedCtx;
  } catch {
    return null;
  }
}

function sweep(
  ctx: AudioContext,
  type: OscillatorType,
  fromHz: number,
  toHz: number,
  seconds: number,
  volume: number
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.type = type;
  osc.frequency.setValueAtTime(fromHz, ctx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, toHz), ctx.currentTime + seconds);
  gain.gain.setValueAtTime(volume, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
  osc.start();
  osc.stop(ctx.currentTime + seconds);
}

export function playEffectSound(kind: EffectSound): void {
  const ctx = audioContext();
  if (!ctx) return;
  try {
    switch (kind) {
      case "laser":
        // Classic descending zap.
        sweep(ctx, "sawtooth", 1400, 180, 0.22, 0.08);
        break;
      case "bulletHit":
        // Short metallic thock.
        sweep(ctx, "square", 520, 140, 0.14, 0.1);
        sweep(ctx, "triangle", 1040, 300, 0.1, 0.06);
        break;
      case "mineHit":
        // Low boom.
        sweep(ctx, "sine", 160, 45, 0.4, 0.16);
        sweep(ctx, "triangle", 320, 80, 0.3, 0.08);
        break;
      case "blast":
        sweep(ctx, "sine", 220, 60, 0.3, 0.12);
        break;
    }
  } catch {
    /* audio is best-effort feedback */
  }
}
