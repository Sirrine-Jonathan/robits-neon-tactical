import { describe, expect, it } from "vitest";
import { safeReturnPath } from "./returnTo";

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
