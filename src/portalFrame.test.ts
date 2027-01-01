import { describe, expect, it } from "vitest";
import portalFrame, { PORTAL_FRAME_ANCESTORS } from "../netlify/edge-functions/portal-frame";

async function runPortalFrame(headers: Record<string, string>) {
  return portalFrame(new Request("https://robits.fun/play"), {
    next: async () => new Response("ok", { headers }),
  });
}

describe("portal frame ancestors", () => {
  it("allows only known portal origins, never a wildcard", () => {
    expect(PORTAL_FRAME_ANCESTORS.split(" ")).not.toContain("*");
    for (const origin of [
      "'self'",
      "https://*.itch.io",
      "https://html-classic.itch.zone",
      "https://*.crazygames.com",
      "capacitor://app.crazygames.com",
      "https://*.coolmathgames.com",
      "https://*.armorgames.com",
    ]) {
      expect(PORTAL_FRAME_ANCESTORS).toContain(origin);
    }
  });

  it("replaces deny headers on /play responses", async () => {
    const response = await runPortalFrame({
      "x-frame-options": "DENY",
      "content-security-policy-report-only": "default-src 'self'; frame-ancestors 'none'",
    });
    expect(response.headers.get("x-frame-options")).toBeNull();
    expect(response.headers.get("content-security-policy")).toBe(
      `frame-ancestors ${PORTAL_FRAME_ANCESTORS}`,
    );
    expect(response.headers.get("content-security-policy-report-only")).toContain(
      `frame-ancestors ${PORTAL_FRAME_ANCESTORS}`,
    );
  });

  it("preserves other directives in an enforced upstream CSP", async () => {
    const response = await runPortalFrame({
      "content-security-policy":
        "default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'",
    });
    const csp = response.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain(`frame-ancestors ${PORTAL_FRAME_ANCESTORS}`);
    expect(csp).not.toContain("frame-ancestors 'none'");
  });

  it("appends frame-ancestors when enforced CSP has none", async () => {
    const response = await runPortalFrame({
      "content-security-policy": "default-src 'self'",
    });
    const csp = response.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain(`frame-ancestors ${PORTAL_FRAME_ANCESTORS}`);
  });

  it("replaces a non-'none' report-only frame-ancestors", async () => {
    const response = await runPortalFrame({
      "content-security-policy-report-only":
        "default-src 'self'; frame-ancestors https://example.com",
    });
    const csp = response.headers.get("content-security-policy-report-only") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain(`frame-ancestors ${PORTAL_FRAME_ANCESTORS}`);
    expect(csp).not.toContain("https://example.com");
  });
});
