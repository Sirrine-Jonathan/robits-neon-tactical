import { describe, expect, it } from "vitest";
import { normalizePushPreferences, shouldSendPush } from "./pushPreferences";

describe("push preferences", () => {
  it("defaults every type on", () => {
    expect(Object.values(normalizePushPreferences(null)).every(Boolean)).toBe(true);
    expect(shouldSendPush(true, null, "turn_ready")).toBe(true);
  });
  it("master off silences everything", () => {
    expect(shouldSendPush(false, null, "invite")).toBe(false);
    expect(shouldSendPush(false, { invite: true }, "invite")).toBe(false);
  });
  it("per-type off only silences that type", () => {
    expect(shouldSendPush(true, { deadline: false }, "deadline")).toBe(false);
    expect(shouldSendPush(true, { deadline: false }, "game_end")).toBe(true);
  });
});
