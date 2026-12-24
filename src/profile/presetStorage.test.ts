import { beforeEach, describe, expect, it } from "vitest";
import {
  getLocalAppearance,
  getLocalPresetPattern,
  getLocalRobotShape,
  setLocalPresetPattern,
  setLocalRobotShape,
  syncLocalAppearanceFromDb,
} from "./presetStorage";

describe("robot appearance localStorage cache (DB is source of truth signed in)", () => {
  beforeEach(() => localStorage.clear());

  it("sign-in sync overwrites stale local picks with the DB copy, guest keys included", () => {
    setLocalPresetPattern("MockRobot", "grid");
    setLocalRobotShape("MockRobot", "dart");
    syncLocalAppearanceFromDb("MockRobot", {
      patternPreset: "hazard-stripes",
      robotShape: "bulwark",
      patternScale: 25,
      patternBg: "#112233",
      patternFg: "#aabbcc",
    });
    expect(getLocalAppearance("MockRobot")).toEqual({
      patternPreset: "hazard-stripes",
      robotShape: "bulwark",
      patternScale: 25,
      patternBg: "#112233",
      patternFg: "#aabbcc",
    });
    // Signed-out play on this device keeps the same robot.
    expect(getLocalAppearance(null).patternPreset).toBe("hazard-stripes");
    expect(getLocalAppearance(null).robotShape).toBe("bulwark");
  });

  it("DB nulls clear stale local picks (solid/default is a real pick)", () => {
    setLocalPresetPattern("MockRobot", "grid");
    setLocalRobotShape("MockRobot", "dart");
    syncLocalAppearanceFromDb("MockRobot", {
      patternPreset: null,
      robotShape: null,
      patternScale: null,
      patternBg: null,
      patternFg: null,
    });
    expect(getLocalPresetPattern("MockRobot")).toBeNull();
    expect(getLocalRobotShape("MockRobot")).toBeNull();
    expect(getLocalAppearance(null).patternPreset).toBeNull();
    expect(getLocalAppearance("MockRobot").patternScale).toBe(0);
  });

  it("pre-migration DB (available=false) leaves the device copy standing", () => {
    setLocalPresetPattern("MockRobot", "grid");
    syncLocalAppearanceFromDb(
      "MockRobot",
      { patternPreset: null, robotShape: null },
      false
    );
    expect(getLocalPresetPattern("MockRobot")).toBe("grid");
  });

  it("a change updates localStorage for signed-out use", () => {
    setLocalPresetPattern("MockRobot", "grid");
    setLocalRobotShape("MockRobot", "dart");
    expect(getLocalAppearance(null).patternPreset).toBe("grid");
    expect(getLocalAppearance(null).robotShape).toBe("dart");
  });
});
