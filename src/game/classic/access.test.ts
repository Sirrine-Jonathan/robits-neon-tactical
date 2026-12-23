import { describe, expect, it } from "vitest";
import {
  isClassicAllowed,
  parseClassicAllowlist,
  requestsClassicMode,
} from "./access";
import { chooseClassicProgram } from "./bot";
import { buildDeck, dealHands, newClassicGame } from "./engine";

describe("classic allowlist gate", () => {
  it("allows only the default select few, case-insensitively", () => {
    expect(isClassicAllowed("Enirrisky")).toBe(true);
    expect(isClassicAllowed(" mica botworks ")).toBe(true);
    expect(isClassicAllowed("Douglas Botworks")).toBe(true);
    expect(isClassicAllowed("Somebody Else")).toBe(false);
    expect(isClassicAllowed("")).toBe(false);
    expect(isClassicAllowed(null)).toBe(false);
    expect(isClassicAllowed(undefined)).toBe(false);
  });

  it("env allowlist replaces the default list", () => {
    expect(parseClassicAllowlist("Alice, Bob")).toEqual(["Alice", "Bob"]);
    expect(isClassicAllowed("Alice", "Alice, Bob")).toBe(true);
    expect(isClassicAllowed("Enirrisky", "Alice, Bob")).toBe(false);
    expect(parseClassicAllowlist("")).toContain("Enirrisky");
  });

  it("detects Classic create/join/submit payloads", () => {
    expect(requestsClassicMode({ mode: "classic" }, {})).toBe(true);
    expect(requestsClassicMode({}, { gameMode: "Classic" })).toBe(true);
    expect(requestsClassicMode({}, { classic: true })).toBe(true);
    expect(requestsClassicMode({}, { mode: "arcade" })).toBe(false);
    expect(requestsClassicMode(null, null)).toBe(false);
  });
});

describe("classic bot", () => {
  it("is secret-blind: its view has no slot for other programs", () => {
    const state = newClassicGame([
      { id: "you", name: "You", isBot: false, color: "cyan" },
      { id: "bot", name: "Bot", isBot: true, color: "red" },
    ]);
    const hands = dealHands(state, () => 0.42);
    const view = { state, robotId: "bot", hand: hands.bot };
    expect(Object.keys(view).sort()).toEqual(["hand", "robotId", "state"]);
    const program = chooseClassicProgram(view);
    expect(program).toHaveLength(5);
    const handIds = new Set(hands.bot.map((c) => c.id));
    for (const c of program) {
      if (c) expect(handIds.has(c.id)).toBe(true);
    }
    // No card from the human hand can appear in the bot program.
    const humanIds = new Set(hands.you.map((c) => c.id));
    for (const c of program) {
      if (c) expect(humanIds.has(c.id)).toBe(false);
    }
  });

  it("programs toward the next checkpoint instead of idling", () => {
    const state = newClassicGame([
      { id: "you", name: "You", isBot: false, color: "cyan" },
      { id: "bot", name: "Bot", isBot: true, color: "red" },
    ]);
    const bot = state.robots[1];
    bot.pos = { x: 2, y: 10 };
    bot.facing = 0;
    const hand = buildDeck().filter((c) => c.kind === "MOVE_1").slice(0, 5);
    const program = chooseClassicProgram({ state, robotId: "bot", hand });
    expect(program.filter(Boolean)).toHaveLength(5);
    expect(program.every((c) => c?.kind === "MOVE_1")).toBe(true);
  });
});
