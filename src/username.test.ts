import { describe, it, expect } from "vitest";
import { validateUsername, nextUsernameChangeAt } from "../netlify/functions/utils/username";

describe("validateUsername", () => {
  it("accepts Mica and hyphenated callsigns", () => {
    expect(validateUsername("Mica")).toEqual({ ok: true, username: "Mica" });
    expect(validateUsername("mica-test-a7f3k").ok).toBe(true);
  });
  it("accepts single spaces between words", () => {
    expect(validateUsername("Mica Botworks")).toEqual({ ok: true, username: "Mica Botworks" });
    expect(validateUsername("Douglas Botworks").ok).toBe(true);
    expect(validateUsername("a b c").ok).toBe(true);
  });
  it("trims leading and trailing space", () => {
    expect(validateUsername("  Mica Botworks  ")).toEqual({ ok: true, username: "Mica Botworks" });
  });
  it("rejects consecutive spaces and other whitespace", () => {
    expect(validateUsername("Mica  Botworks").ok).toBe(false);
    expect(validateUsername("Mica\tBotworks").ok).toBe(false);
  });
  it("rejects short, long, and reserved names", () => {
    expect(validateUsername("ab").ok).toBe(false);
    expect(validateUsername("a".repeat(25)).ok).toBe(false);
    expect(validateUsername("Admin").ok).toBe(false);
  });
  it("accepts the 3 and 24 character bounds", () => {
    expect(validateUsername("abc").ok).toBe(true);
    expect(validateUsername("a".repeat(24)).ok).toBe(true);
    expect(validateUsername("Mica Botworks The Third!").ok).toBe(false);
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
