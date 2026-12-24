import { describe, expect, it, vi } from "vitest";
import {
  blockUser,
  gameVisibleToViewer,
  hiddenUserIds,
  isBlockedEitherWay,
} from "../netlify/functions/utils/blocks";
import { scopeForEndpoint } from "../netlify/functions/utils/apiTokens";

const sqlText = (stmt: any): string =>
  (stmt?.queryChunks ?? [])
    .map((c: any) => (typeof c === "string" ? c : c?.value?.join?.("") ?? ""))
    .join(" ");

describe("blocking", () => {
  it("hides people in both directions, never yourself", () => {
    const rows = [
      { blocker_id: "me", blocked_id: "them" },
      { blocker_id: "other", blocked_id: "me" },
      { blocker_id: "a", blocked_id: "b" },
    ];
    expect([...hiddenUserIds(rows, "me")].sort()).toEqual(["other", "them"]);
    expect([...hiddenUserIds(rows, "them")]).toEqual(["me"]);
  });

  it("hides joinable games containing a blocked participant, both ways", () => {
    const hiddenFromMe = hiddenUserIds(
      [{ blocker_id: "me", blocked_id: "them" }],
      "me"
    );
    const hiddenFromThem = hiddenUserIds(
      [{ blocker_id: "me", blocked_id: "them" }],
      "them"
    );
    // Their waiting game is hidden from me; my waiting game is
    // hidden from them, even with other players in it.
    expect(gameVisibleToViewer(["them", "x"], "me", hiddenFromMe)).toBe(false);
    expect(gameVisibleToViewer(["me", "x"], "them", hiddenFromThem)).toBe(false);
    // Unrelated games stay visible; bots (null userId) never hide.
    expect(gameVisibleToViewer(["x", null], "me", hiddenFromMe)).toBe(true);
  });

  it("keeps games you already joined visible so active matches are not stranded", () => {
    const hidden = new Set(["them"]);
    expect(gameVisibleToViewer(["me", "them"], "me", hidden)).toBe(true);
  });

  it("block inserts the row and removes friendships both directions in one batch", async () => {
    const batch = vi.fn(async (_stmts: any[]) => []);
    const db = {
      execute: vi.fn((stmt: any) => stmt),
      batch,
    };
    await blockUser(db, "me", "them");
    expect(batch).toHaveBeenCalledTimes(1);
    const all = batch.mock.calls[0][0].map(sqlText).join("\n");
    expect(all).toContain("INSERT INTO user_blocks");
    expect(all).toContain("DELETE FROM friendships");
  });

  it("isBlockedEitherWay is false for self and checks both directions", async () => {
    const db = { execute: vi.fn(async (..._args: any[]) => [{ hit: 1 }]) };
    await expect(isBlockedEitherWay(db, "me", "me")).resolves.toBe(false);
    expect(db.execute).not.toHaveBeenCalled();
    await expect(isBlockedEitherWay(db, "me", "them")).resolves.toBe(true);
    const text = sqlText(db.execute.mock.calls.at(-1)?.[0]);
    expect(text).toContain("blocker_id");
    expect(text).toContain("blocked_id");
  });

  it("API tokens can never block or unblock", () => {
    expect(scopeForEndpoint("blocks", "POST")).toBe("deny");
    expect(scopeForEndpoint("blocks", "DELETE")).toBe("deny");
    expect(scopeForEndpoint("blocks", "GET")).toBe("deny");
  });
});
