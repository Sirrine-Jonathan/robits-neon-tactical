import { describe, expect, it } from "vitest";
import portalFrame, {
  PORTAL_FRAME_ANCESTORS,
} from "../netlify/edge-functions/portal-frame";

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
    const response = await portalFrame(new Request("https://robits.fun/play"), {
      next: async () =>
        new Response("ok", {
          headers: {
            "x-frame-options": "DENY",
            "content-security-policy-report-only":
              "default-src 'self'; frame-ancestors 'none'",
          },
        }),
    });
    expect(response.headers.get("x-frame-options")).toBeNull();
    expect(response.headers.get("content-security-policy")).toBe(
      `frame-ancestors ${PORTAL_FRAME_ANCESTORS}`
    );
    expect(
      response.headers.get("content-security-policy-report-only")
    ).toContain(`frame-ancestors ${PORTAL_FRAME_ANCESTORS}`);
  });
});
