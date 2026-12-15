import { describe, it, expect } from "vitest";
import { validateUsername, nextUsernameChangeAt } from "../netlify/functions/utils/username";

describe("validateUsername", () => {
  it("accepts Mica and hyphenated callsigns", () => {
    expect(validateUsername("Mica")).toEqual({ ok: true, username: "Mica" });
    expect(validateUsername("mica-test-a7f3k").ok).toBe(true);
  });
  it("rejects short, long, spaced, and reserved names", () => {
    expect(validateUsername("ab").ok).toBe(false);
    expect(validateUsername("a".repeat(25)).ok).toBe(false);
    expect(validateUsername("has space").ok).toBe(false);
    expect(validateUsername("Admin").ok).toBe(false);
  });
});

describe("nextUsernameChangeAt", () => {
  it("first change is always allowed", () => {
    expect(nextUsernameChangeAt(null)).toBeNull();
  });
  it("enforces 10 days", () => {
    const changed = new Date("2026-12-14T00:00:00Z");
    expect(nextUsernameChangeAt(changed, new Date("2026-12-20T00:00:00Z"))?.toISOString())
      .toBe("2026-12-24T00:00:00.000Z");
    expect(nextUsernameChangeAt(changed, new Date("2026-12-24T00:00:01Z"))).toBeNull();
  });
});
