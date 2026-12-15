import { describe, it, expect } from "vitest";
import { validateWebhookUrl, signWebhook, webhookEventForNotification } from "../netlify/functions/utils/webhookDispatch";
import { rateLimitOk, WEBMCP_TOOLS } from "./services/webmcp";

describe("webhook url validation", () => {
  it("accepts public https, rejects http/localhost/private", () => {
    expect(validateWebhookUrl("https://example.com/hook")).toContain("example.com");
    expect(validateWebhookUrl("http://example.com/hook")).toBeNull();
    expect(validateWebhookUrl("https://localhost/hook")).toBeNull();
    expect(validateWebhookUrl("https://192.168.1.5/hook")).toBeNull();
    expect(validateWebhookUrl("https://10.0.0.1/hook")).toBeNull();
  });
  it("signs deterministically and maps notification types", () => {
    expect(signWebhook("whsec_x", "123", "{}")).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(webhookEventForNotification("turn_execution")).toBe("turn_ready");
    expect(webhookEventForNotification("move_reminder")).toBe("deadline_reminder");
    expect(webhookEventForNotification("unknown")).toBeNull();
  });
});
describe("webmcp tools", () => {
  it("exposes the bot action set and rate limits", () => {
    const names = WEBMCP_TOOLS.map((t) => t.name);
    for (const n of ["robits_create_account","robits_sign_in","robits_create_game","robits_join_game","robits_add_friend","robits_list_games","robits_get_game_state","robits_submit_moves"]) {
      expect(names).toContain(n);
    }
    expect(rateLimitOk("test-tool", 2)).toBe(true);
    expect(rateLimitOk("test-tool", 2)).toBe(true);
    expect(rateLimitOk("test-tool", 2)).toBe(false);
  });
});
