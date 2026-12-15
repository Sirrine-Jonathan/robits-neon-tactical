import { describe, expect, it } from "vitest";
import {
  authBaseFromJwks,
  emailChangeCodeMatches,
  emailSenderConfig,
  generateEmailChangeCode,
  hashEmailChangeCode,
  normalizeEmail,
} from "../netlify/functions/utils/emailChange";

describe("email change helpers", () => {
  it("normalizes and validates addresses", () => {
    expect(normalizeEmail("  New@Example.COM ")).toBe("new@example.com");
    expect(normalizeEmail("not-an-email")).toBeNull();
    expect(normalizeEmail(42)).toBeNull();
  });

  it("generates 6-digit codes", () => {
    for (let i = 0; i < 50; i++) {
      expect(generateEmailChangeCode()).toMatch(/^\d{6}$/);
    }
  });

  it("hash binds code to user and target address", () => {
    const hash = hashEmailChangeCode("user-1", "new@example.com", "123456");
    expect(hash).not.toContain("123456");
    expect(emailChangeCodeMatches("user-1", "new@example.com", "123456", hash)).toBe(true);
    expect(emailChangeCodeMatches("user-1", "new@example.com", "123457", hash)).toBe(false);
    expect(emailChangeCodeMatches("user-2", "new@example.com", "123456", hash)).toBe(false);
    expect(emailChangeCodeMatches("user-1", "other@example.com", "123456", hash)).toBe(false);
    expect(emailChangeCodeMatches("user-1", "new@example.com", "123456", "junk")).toBe(false);
  });

  it("derives auth base from JWKS URL", () => {
    expect(
      authBaseFromJwks("https://example.neonauth.tech/neondb/auth/.well-known/jwks.json")
    ).toBe("https://example.neonauth.tech/neondb/auth");
    expect(authBaseFromJwks(undefined)).toBeNull();
  });

  it("sender requires both env vars", () => {
    expect(emailSenderConfig({} as any)).toBeNull();
    expect(emailSenderConfig({ RESEND_API_KEY: "k" } as any)).toBeNull();
    expect(
      emailSenderConfig({ RESEND_API_KEY: "k", EMAIL_FROM: "Robits <noreply@robits.fun>" } as any)
    ).toEqual({ apiKey: "k", from: "Robits <noreply@robits.fun>" });
  });
});
