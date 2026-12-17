import { describe, it, expect } from "vitest";
// @ts-ignore netlify function util
import { withoutPresentViewers } from "../../netlify/functions/utils/presence";

describe("withoutPresentViewers", () => {
  it("drops fresh viewers, keeps others", async () => {
    const db = { execute: async () => ({ rows: [{ user_id: "a" }] }) };
    expect(await withoutPresentViewers(db, 1, ["a", "b"])).toEqual(["b"]);
  });
  it("fail-open when table missing", async () => {
    const db = { execute: async () => { throw new Error("relation game_presence does not exist"); } };
    expect(await withoutPresentViewers(db, 1, ["a"])).toEqual(["a"]);
  });
});
