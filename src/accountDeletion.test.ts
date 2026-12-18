import { describe, expect, it, vi } from "vitest";
import {
  confirmationMatches,
  deleteAccount,
  DELETED_PLAYER_NAME,
  likeContains,
} from "../netlify/functions/utils/accountDeletion";
import { scopeForEndpoint } from "../netlify/functions/utils/apiTokens";

const sqlText = (stmt: any): string =>
  (stmt?.queryChunks ?? [])
    .map((c: any) => (typeof c === "string" ? c : c?.value?.join?.("") ?? ""))
    .join(" ");

describe("account deletion", () => {
  it("confirmation must match the callsign exactly", () => {
    expect(confirmationMatches("MockRobot", "MockRobot")).toBe(true);
    expect(confirmationMatches("mockrobot", "MockRobot")).toBe(false);
    expect(confirmationMatches(" MockRobot", "MockRobot")).toBe(false);
    expect(confirmationMatches(undefined, "MockRobot")).toBe(false);
  });

  it("LIKE patterns escape wildcards in callsigns", () => {
    expect(likeContains("a_b%c\\d")).toBe("%a\\_b\\%c\\\\d%");
  });

  it("API tokens can never delete an account", () => {
    expect(scopeForEndpoint("delete-account", "POST")).toBe("deny");
  });

  it("batches anonymization, personal deletes, profile and auth removal", async () => {
    const batch = vi.fn(async (_stmts: any[]) => []);
    const db = {
      execute: vi.fn((stmt: any) => {
        const text = sqlText(stmt);
        if (text.includes("to_regclass")) return Promise.resolve([{ reg: "public.x" }]);
        if (text.includes("select")) return Promise.resolve([]);
        return stmt;
      }),
      batch,
    };
    await deleteAccount(db, {
      userId: "00000000-0000-0000-0000-000000000001",
      username: "MockRobot",
      email: "mock@example.com",
    });
    expect(batch).toHaveBeenCalledTimes(1);
    const all = batch.mock.calls[0][0].map(sqlText).join("\n");
    expect(all).toContain("delete from games");
    expect(all).toContain("update game_players");
    expect(all).toContain("delete from friendships");
    expect(all).toContain("delete from api_tokens");
    expect(all).toContain("delete from user_webhooks");
    expect(all).toContain("delete from account_invite_codes");
    expect(all).toContain("delete from users");
    expect(all).toContain("neon_auth.session");
    expect(all).toContain("neon_auth.account");
    expect(all).toContain('neon_auth."user"');
    expect(DELETED_PLAYER_NAME).toBe("Deleted player");
  });
});
