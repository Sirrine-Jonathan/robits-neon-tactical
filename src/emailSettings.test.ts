import { describe, expect, it } from "vitest";
import { canReceiveEmailUpdates, isValidEmail } from "./emailSettings";

describe("canReceiveEmailUpdates", () => {
  it("requires verified and opted in", () => {
    expect(canReceiveEmailUpdates({ emailVerified: true, emailUpdatesEnabled: true })).toBe(true);
    expect(canReceiveEmailUpdates({ emailVerified: false, emailUpdatesEnabled: true })).toBe(false);
    expect(canReceiveEmailUpdates({ emailVerified: null, emailUpdatesEnabled: true })).toBe(false);
    expect(canReceiveEmailUpdates({ emailVerified: true, emailUpdatesEnabled: false })).toBe(false);
  });
});

describe("isValidEmail", () => {
  it("accepts normal addresses, rejects junk", () => {
    expect(isValidEmail("a@b.co")).toBe(true);
    expect(isValidEmail(" a@b.co ")).toBe(true);
    expect(isValidEmail("not-an-email")).toBe(false);
    expect(isValidEmail("a@b")).toBe(false);
    expect(isValidEmail("")).toBe(false);
  });
});
