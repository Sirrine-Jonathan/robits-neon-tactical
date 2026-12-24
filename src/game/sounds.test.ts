import { describe, it, expect, beforeEach } from "vitest";
import {
  DEFAULT_SOUND_VOLUME,
  SOUND_MUTED_STORAGE_KEY,
  SOUND_SETTINGS_EVENT,
  SOUND_RECIPES,
  SOUND_VOLUME_STORAGE_KEY,
  setSoundMuted,
  setSoundVolume,
  soundForSnapshot,
  soundMuted,
  soundVolume,
  type EffectSound,
} from "./sounds";

describe("sound settings", () => {
  beforeEach(() => localStorage.clear());

  it("defaults to unmuted at reduced volume", () => {
    expect(soundMuted()).toBe(false);
    expect(soundVolume()).toBe(DEFAULT_SOUND_VOLUME);
    expect(DEFAULT_SOUND_VOLUME).toBeLessThanOrEqual(0.4);
  });

  it("persists mute and volume per device", () => {
    setSoundMuted(true);
    expect(localStorage.getItem(SOUND_MUTED_STORAGE_KEY)).toBe("on");
    expect(soundMuted()).toBe(true);
    setSoundMuted(false);
    expect(soundMuted()).toBe(false);

    setSoundVolume(0.6);
    expect(localStorage.getItem(SOUND_VOLUME_STORAGE_KEY)).toBe("0.6");
    expect(soundVolume()).toBe(0.6);
  });

  it("announces setting changes so mounted controls stay in sync", () => {
    let heard = 0;
    const listener = () => { heard += 1; };
    window.addEventListener(SOUND_SETTINGS_EVENT, listener);
    setSoundMuted(true);
    setSoundVolume(0.5);
    window.removeEventListener(SOUND_SETTINGS_EVENT, listener);
    expect(heard).toBe(2);
  });

  it("clamps volume and falls back reduced on corrupt values", () => {
    setSoundVolume(4);
    expect(soundVolume()).toBe(1);
    setSoundVolume(-2);
    expect(soundVolume()).toBe(0);
    localStorage.setItem(SOUND_VOLUME_STORAGE_KEY, "loud!");
    expect(soundVolume()).toBe(DEFAULT_SOUND_VOLUME);
  });
});

describe("procedural recipes", () => {
  it("every sound is unique and stays under the reduced gain ceiling", () => {
    const signatures = new Map<string, EffectSound>();
    for (const [kind, parts] of Object.entries(SOUND_RECIPES) as [EffectSound, typeof SOUND_RECIPES[EffectSound]][]) {
      expect(parts.length).toBeGreaterThan(0);
      for (const part of parts) {
        // Old effects peaked at 0.16 before any master gain; the
        // loudest single part now peaks at 0.09 and the master
        // defaults to 0.35 on top of that.
        expect(part.gain).toBeLessThanOrEqual(0.09);
        expect(part.seconds).toBeGreaterThan(0);
        expect(part.seconds).toBeLessThanOrEqual(0.5);
      }
      const signature = JSON.stringify(parts);
      expect(signatures.has(signature), `${kind} duplicates ${signatures.get(signature)}`).toBe(false);
      signatures.set(signature, kind);
    }
  });
});

describe("soundForSnapshot coverage", () => {
  it("maps every special move to its own sound", () => {
    expect(soundForSnapshot({ commandType: "SHOOT", effect: { kind: "SHOOT" } })).toBe("shoot");
    expect(soundForSnapshot({ commandType: "SHIELD", effect: { kind: "SHIELD" } })).toBe("shield");
    expect(soundForSnapshot({ commandType: "BLAST", effect: { kind: "BLAST", hitIds: ["r2"] } })).toBe("blast");
    expect(soundForSnapshot({ commandType: "LASER", effect: { kind: "LASER" } })).toBe("laser");
    expect(soundForSnapshot({ commandType: "MINE", effect: { kind: "MINE", mineAction: "placed" } })).toBe("minePlace");
    expect(soundForSnapshot({ commandType: "MINE", effect: { kind: "MINE", mineAction: "exploded", hitIds: ["r2"] } })).toBe("mineHit");
  });

  it("distinguishes bullet travel, hit, stop, and shield blocks", () => {
    expect(soundForSnapshot({ reason: "Bullet advanced to column 3, row 4", effect: { kind: "BULLET" } })).toBe("bulletAdvance");
    expect(soundForSnapshot({ effect: { kind: "BULLET", hitIds: ["r2"] } })).toBe("bulletHit");
    expect(soundForSnapshot({ reason: "Bullet stopped at column 3, row 4", effect: { kind: "BULLET" } })).toBe("bulletStop");
    expect(soundForSnapshot({ effect: { kind: "BULLET", blockedIds: ["r2"] } })).toBe("shieldBlock");
    expect(soundForSnapshot({ reason: "Bullet push east blocked by a wall", effect: { kind: "BULLET", pushBlocked: true } })).toBe("bulletStop");
    expect(soundForSnapshot({ reason: "Bullet pushed a bullet east", effect: { kind: "BULLET", pushedIds: ["v"] } })).toBe("bulletAdvance");
    expect(soundForSnapshot({ effect: { kind: "MINE", mineAction: "blocked", blockedIds: ["r2"] } })).toBe("shieldBlock");
    // A failed mine placement must not leak a hidden mine by ear.
    expect(soundForSnapshot({ effect: { kind: "MINE", mineAction: "failed" } })).toBeNull();
  });

  it("maps every hazard to its own sound", () => {
    expect(soundForSnapshot({ commandType: "CONVEYOR", reason: "Conveyor Slide" })).toBe("conveyor");
    expect(soundForSnapshot({ commandType: "CONVEYOR", reason: "Conveyor blocked" })).toBe("conveyorBlocked");
    expect(soundForSnapshot({ commandType: "ROTATOR", reason: "Instant Rotate CW" })).toBe("rotatorCw");
    expect(soundForSnapshot({ commandType: "ROTATOR", reason: "Instant Rotate CCW" })).toBe("rotatorCcw");
    expect(soundForSnapshot({ commandType: "WARP", reason: "Teleported" })).toBe("warp");
    expect(soundForSnapshot({ commandType: "WARP", reason: "Warp blocked: no available warp tile" })).toBe("warpBlocked");
    expect(soundForSnapshot({ commandType: "SLICK", reason: "Oil Slide" })).toBe("slick");
    expect(soundForSnapshot({ commandType: "SLICK", reason: "Oil slick: no momentum, no slide" })).toBe("slickBlocked");
    expect(soundForSnapshot({ commandType: "MAGNET", reason: "Magnet Pull", effect: { kind: "MAGNET", hitIds: ["r1"] } })).toBe("magnet");
    expect(soundForSnapshot({ commandType: "MAGNET", reason: "Magnet pull blocked: tile occupied" })).toBe("magnetBlocked");
    expect(soundForSnapshot({ commandType: "SPAWN", reason: "Spawned Coins" })).toBe("coinSpawner");
    expect(soundForSnapshot({ commandType: "LIGHTNING", reason: "Lightning shock: next command skipped" })).toBe("shock");
    expect(soundForSnapshot({ commandType: "LIGHTNING", reason: "Lightning rerolled to column 2, row 3", effect: { kind: "LIGHTNING" } })).toBe("lightningReroll");
    expect(soundForSnapshot({ commandType: "COIN", reason: "Collected Coin" })).toBe("coin");
  });

  it("maps every move execution to its own sound", () => {
    expect(soundForSnapshot({ commandType: "MOVE", reason: "Moved to 3,4" })).toBe("moveForward");
    expect(soundForSnapshot({ commandType: "MOVE_FORWARD", reason: "Moved to 3,4" })).toBe("moveForward");
    expect(soundForSnapshot({ commandType: "MOVE", reason: "Move blocked by wall" })).toBe("wallHit");
    expect(soundForSnapshot({ commandType: "MOVE", reason: "Move blocked by board edge" })).toBe("wallHit");
    expect(soundForSnapshot({ commandType: "SLICK", reason: "Oil slide blocked by wall" })).toBe("wallHit");
    expect(soundForSnapshot({ commandType: "CONVEYOR", reason: "Conveyor blocked by wall" })).toBe("wallHit");
    expect(soundForSnapshot({ commandType: "MOVE", reason: "Move blocked by another robot" })).toBe("moveBlocked");
    expect(soundForSnapshot({ commandType: "TURN_LEFT", reason: "Turned Left" })).toBe("turnLeft");
    expect(soundForSnapshot({ commandType: "TURN_RIGHT", reason: "Turned Right" })).toBe("turnRight");
    expect(soundForSnapshot({ commandType: "STAY", reason: "Stayed" })).toBe("stay");
    expect(soundForSnapshot({ commandType: "SKIP", reason: "Skipped" })).toBe("skipped");
  });

  it("announces a disabled special, and stays quiet only for INITIAL", () => {
    expect(soundForSnapshot({ commandType: "LASER", reason: "LASER is not enabled in this game" })).toBe("specialDenied");
    expect(soundForSnapshot({ commandType: undefined, reason: "INITIAL" })).toBeNull();
  });
});
