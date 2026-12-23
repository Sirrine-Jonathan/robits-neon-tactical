import { describe, expect, it } from "vitest";
import { isUniqueViolation } from "../netlify/functions/utils/challengeDb";

describe("isUniqueViolation", () => {
  it("detects a bare Postgres unique violation", () => {
    expect(isUniqueViolation({ code: "23505" })).toBe(true);
  });

  it("detects drizzle-wrapped violations (first-click 500 regression)", () => {
    const wrapped = new Error("Failed query: insert into games ...", {
      cause: Object.assign(new Error("duplicate key value violates unique constraint"), {
        code: "23505",
      }),
    } as any);
    expect(isUniqueViolation(wrapped)).toBe(true);
  });

  it("does not treat other errors as collisions", () => {
    expect(isUniqueViolation(new Error("connection reset"))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation(undefined)).toBe(false);
  });
});
