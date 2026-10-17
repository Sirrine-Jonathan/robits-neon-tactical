import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  verify: vi.fn(), db: vi.fn(), update: vi.fn(), set: vi.fn(),
  where: vi.fn(), returning: vi.fn(),
}));
vi.mock("../netlify/functions/utils/auth", () => ({ verifyNeonToken: mocks.verify }));
vi.mock("../netlify/functions/utils/db", () => ({ getDbClient: mocks.db }));
import { handler } from "../netlify/functions/update-profile";

const appearance = { robotColor: "cyan", robotShape: "tank", robotSymbol: "⚡" };
const request = (body: unknown) => handler({
  httpMethod: "POST", headers: { authorization: "Bearer test-fixture" },
  body: typeof body === "string" ? body : JSON.stringify(body),
} as any, {} as any, vi.fn()) as Promise<any>;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.verify.mockResolvedValue({ userId: "fixture-user" });
  mocks.db.mockReturnValue({ update: mocks.update });
  mocks.update.mockReturnValue({ set: mocks.set });
  mocks.set.mockReturnValue({ where: mocks.where });
  mocks.where.mockReturnValue({ returning: mocks.returning });
  mocks.returning.mockResolvedValue([{ ...appearance, email: "private@example.invalid", passwordHash: "fixture" }]);
});

describe("profile appearance endpoint boundary", () => {
  it.each(["{", null, [], {}, { ...appearance, robotColor: "arbitrary" },
    { ...appearance, robotShape: 3 }, { ...appearance, robotSymbol: [] }])(
    "refuses malformed or unsupported appearance before database access: %j", async (body) => {
      expect((await request(body)).statusCode).toBe(400);
      expect(mocks.db).not.toHaveBeenCalled();
    });
  it("returns only public appearance fields", async () => {
    const result = await request(appearance);
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toEqual({ user: appearance });
  });
  it("does not expose internal database failures", async () => {
    mocks.returning.mockRejectedValue(new Error("internal-fixture-detail"));
    const result = await request(appearance);
    expect(result.statusCode).toBe(500);
    expect(result.body).not.toContain("internal-fixture-detail");
  });
  it("refuses authentication failures before database access", async () => {
    mocks.verify.mockRejectedValue(new Error("invalid"));
    expect((await request(appearance)).statusCode).toBe(401);
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it("reports absent users", async () => {
    mocks.returning.mockResolvedValue([]);
    expect((await request(appearance)).statusCode).toBe(404);
  });
});
