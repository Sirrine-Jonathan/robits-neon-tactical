import { describe, expect, it } from "vitest";
import { safeReturnPath, safeUnlockReturnPath } from "./returnTo";

describe("safeReturnPath (invite-link return after auth)", () => {
  it("returns to the game from ProtectedRoute state", () => {
    expect(safeReturnPath({ from: { pathname: "/game/abc123", search: "" } })).toBe("/game/abc123");
  });
  it("honors a same-site ?next= path", () => {
    expect(safeReturnPath(null, "?next=%2Fgame%2Fabc123")).toBe("/game/abc123");
  });
  it("falls back to the lobby with no destination", () => {
    expect(safeReturnPath(null)).toBe("/lobby");
    expect(safeReturnPath({})).toBe("/lobby");
  });
  it("rejects off-site and auth-loop destinations", () => {
    expect(safeReturnPath(null, "?next=https%3A%2F%2Fevil.example")).toBe("/lobby");
    expect(safeReturnPath(null, "?next=%2F%2Fevil.example")).toBe("/lobby");
    expect(safeReturnPath({ from: { pathname: "/login" } })).toBe("/lobby");
  });
});

describe("safeUnlockReturnPath (checkout return destination)", () => {
  it("honors challenge and match invite paths", () => {
    expect(safeUnlockReturnPath("/challenge/AbC123_-x")).toBe("/challenge/AbC123_-x");
    expect(safeUnlockReturnPath("/challenge/AbC123?source=instagram")).toBe("/challenge/AbC123?source=instagram");
    expect(safeUnlockReturnPath("/game/258")).toBe("/game/258");
    expect(safeUnlockReturnPath("/game/aB3dEf")).toBe("/game/aB3dEf");
  });
  it("rejects everything else, including same-site non-challenge paths", () => {
    for (const bad of [
      "https://evil.example/challenge/x", "//evil.example", "/lobby", "/unlock",
      "/challenge/", "/challenge/a/b", "/challenge/a?next=/lobby",
      "/challenge/a?source=evil", "/game/1?source=instagram",
      "/challenge/a%2f..%2flobby", "/challenge/a#frag", "challenge/a",
      "/login?next=/challenge/a", "", null, undefined, 42,
    ]) {
      expect(safeUnlockReturnPath(bad as any)).toBeNull();
    }
  });
});
