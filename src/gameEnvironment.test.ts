import { describe, expect, it, vi } from "vitest";
import {
  environmentForHost,
  environmentForUrl,
  resolveGameEnvironment,
  gameEnvironmentOf,
  isInEnvironment,
  ensureGameEnvironmentColumn,
  resetGameEnvironmentColumnCacheForTests,
  notificationPayloadEnvironment,
  filterNotificationsForEnvironment,
} from "../netlify/functions/utils/gameEnvironment";
import { ensureMultiplayerBots } from "../netlify/functions/utils/multiplayerBots";

describe("environmentForHost", () => {
  it("maps production hosts", () => {
    expect(environmentForHost("robits.fun")).toBe("production");
    expect(environmentForHost("www.robits.fun")).toBe("production");
    expect(environmentForHost("robits.netlify.app")).toBe("production");
    expect(environmentForHost("ROBITS.FUN:443")).toBe("production");
  });

  it("maps the dev branch deploy", () => {
    expect(environmentForHost("dev--robits.netlify.app")).toBe("dev");
  });

  it("isolates every preview/branch/unique deploy per host", () => {
    expect(environmentForHost("deploy-preview-123--robits.netlify.app")).toBe(
      "preview:deploy-preview-123--robits.netlify.app"
    );
    expect(environmentForHost("feat-x--robits.netlify.app")).toBe(
      "preview:feat-x--robits.netlify.app"
    );
    expect(
      environmentForHost("deploy-preview-123--robits.netlify.app")
    ).not.toBe(environmentForHost("deploy-preview-124--robits.netlify.app"));
  });

  it("maps local development", () => {
    expect(environmentForHost("localhost:8888")).toBe("local");
    expect(environmentForHost("127.0.0.1:5173")).toBe("local");
    expect(environmentForHost("[::1]:8888")).toBe("local");
  });

  it("rejects lookalike and unknown hosts", () => {
    expect(environmentForHost("robits.fun.evil.example")).toBeNull();
    expect(environmentForHost("evilrobits.fun")).toBeNull();
    expect(environmentForHost("dev--robits.netlify.app.evil.example")).toBeNull();
    expect(environmentForHost("example.com")).toBeNull();
    expect(environmentForHost("")).toBeNull();
    expect(environmentForHost(undefined)).toBeNull();
    expect(environmentForHost("not a host")).toBeNull();
  });
});

describe("resolveGameEnvironment", () => {
  it("routed Robits Host wins over a stale APP_URL", () => {
    expect(
      resolveGameEnvironment(
        { headers: { host: "dev--robits.netlify.app" } },
        { APP_URL: "https://robits.fun" }
      )
    ).toBe("dev");
    expect(
      resolveGameEnvironment(
        { headers: { host: "deploy-preview-9--robits.netlify.app" } },
        { APP_URL: "https://dev--robits.netlify.app" }
      )
    ).toBe("preview:deploy-preview-9--robits.netlify.app");
  });

  it("falls back to APP_URL for unknown or missing Host", () => {
    expect(
      resolveGameEnvironment(
        { headers: { host: "internal.example" } },
        { APP_URL: "https://dev--robits.netlify.app" }
      )
    ).toBe("dev");
    expect(resolveGameEnvironment(undefined, { APP_URL: "https://robits.fun" })).toBe(
      "production"
    );
    expect(environmentForUrl("https://www.robits.fun/game/abc")).toBe("production");
    expect(environmentForUrl("not a url")).toBeNull();
  });

  it("isolates unknown hosts instead of pooling them with production", () => {
    expect(resolveGameEnvironment({ headers: { host: "staging.example.com" } }, {})).toBe(
      "other:staging.example.com"
    );
  });

  it("defaults to production with no Host and no APP_URL (scheduled work)", () => {
    expect(resolveGameEnvironment(undefined, {})).toBe("production");
    expect(resolveGameEnvironment({ headers: {} }, {})).toBe("production");
  });

  it("ignores client-supplied environment claims", () => {
    // Only Host is read: spoofed headers cannot relabel a dev
    // request as production or vice versa.
    expect(
      resolveGameEnvironment(
        {
          headers: {
            host: "dev--robits.netlify.app",
            "x-environment": "production",
            "x-robits-environment": "production",
          },
        } as any,
        {}
      )
    ).toBe("dev");
    expect(
      resolveGameEnvironment(
        { headers: { host: "robits.fun", "x-environment": "dev" } } as any,
        {}
      )
    ).toBe("production");
  });
});

describe("stored row environment", () => {
  it("legacy rows without a stamp are production", () => {
    expect(gameEnvironmentOf({})).toBe("production");
    expect(gameEnvironmentOf({ environment: null })).toBe("production");
    expect(gameEnvironmentOf({ environment: "" })).toBe("production");
    expect(gameEnvironmentOf(null)).toBe("production");
    expect(isInEnvironment({}, "production")).toBe(true);
    expect(isInEnvironment({}, "dev")).toBe(false);
  });

  it("stamped rows match only their own environment", () => {
    expect(isInEnvironment({ environment: "dev" }, "dev")).toBe(true);
    expect(isInEnvironment({ environment: "dev" }, "production")).toBe(false);
    expect(
      isInEnvironment(
        { environment: "preview:a--robits.netlify.app" },
        "preview:b--robits.netlify.app"
      )
    ).toBe(false);
  });
});

describe("ensureGameEnvironmentColumn", () => {
  it("adds the column with a production default, backfills, indexes, and caches", async () => {
    resetGameEnvironmentColumnCacheForTests();
    const statements: string[] = [];
    const db = {
      execute: vi.fn(async (query: any) => {
        statements.push(JSON.stringify(query));
        return [];
      }),
    };
    await ensureGameEnvironmentColumn(db);
    await ensureGameEnvironmentColumn(db);
    expect(db.execute).toHaveBeenCalledTimes(3);
    const joined = statements.join("\n");
    expect(joined).toContain("ADD COLUMN IF NOT EXISTS environment");
    expect(joined).toContain("DEFAULT 'production'");
    expect(joined).toContain("games_environment_status_idx");
    resetGameEnvironmentColumnCacheForTests();
  });

  it("clears the cache on failure so the next request retries", async () => {
    resetGameEnvironmentColumnCacheForTests();
    const failing = { execute: vi.fn(async () => { throw new Error("db down"); }) };
    await expect(ensureGameEnvironmentColumn(failing)).rejects.toThrow("db down");
    const ok = { execute: vi.fn(async () => []) };
    await expect(ensureGameEnvironmentColumn(ok)).resolves.toBeUndefined();
    expect(ok.execute).toHaveBeenCalledTimes(3);
    resetGameEnvironmentColumnCacheForTests();
  });
});

describe("notificationPayloadEnvironment", () => {
  it("reads the stamp and game id", () => {
    expect(
      notificationPayloadEnvironment(JSON.stringify({ gameId: 7, environment: "dev" }))
    ).toEqual({ environment: "dev", gameId: 7 });
  });

  it("legacy game payloads have a game id but no stamp", () => {
    expect(notificationPayloadEnvironment(JSON.stringify({ gameId: 7 }))).toEqual({
      environment: null,
      gameId: 7,
    });
  });

  it("account-level and malformed payloads are environment-free", () => {
    expect(notificationPayloadEnvironment(JSON.stringify({ friendId: "u1" }))).toEqual({
      environment: null,
      gameId: null,
    });
    expect(notificationPayloadEnvironment("not json")).toEqual({
      environment: null,
      gameId: null,
    });
    expect(notificationPayloadEnvironment(null)).toEqual({
      environment: null,
      gameId: null,
    });
  });
});

describe("filterNotificationsForEnvironment", () => {
  const note = (payload: unknown) => ({ payload: JSON.stringify(payload) });
  const fakeDb = (gameRows: any[]) => ({
    execute: vi.fn(async () => []),
    select: () => ({
      from: () => ({ where: async () => gameRows }),
    }),
  });

  it("keeps stamped matches and account-level notes, drops other environments", async () => {
    resetGameEnvironmentColumnCacheForTests();
    const notes = [
      note({ gameId: 1, environment: "dev" }),
      note({ gameId: 2, environment: "production" }),
      note({ friendId: "u2" }),
    ];
    const visible = await filterNotificationsForEnvironment(fakeDb([]), notes, "dev");
    expect(visible).toEqual([notes[0], notes[2]]);
    resetGameEnvironmentColumnCacheForTests();
  });

  it("legacy unstamped game notes resolve through the game's stamp", async () => {
    resetGameEnvironmentColumnCacheForTests();
    const notes = [note({ gameId: 1 }), note({ gameId: 2 }), note({ gameId: 3 })];
    const db = fakeDb([
      { gameId: 1, environment: "dev" },
      { gameId: 2, environment: "production" },
      // game 3 deleted: legacy default is production
    ]);
    expect(await filterNotificationsForEnvironment(db, notes, "dev")).toEqual([notes[0]]);
    expect(await filterNotificationsForEnvironment(db, notes, "production")).toEqual([
      notes[1],
      notes[2],
    ]);
    resetGameEnvironmentColumnCacheForTests();
  });
});

describe("ensureMultiplayerBots environment scoping", () => {
  it("stamps bot-hosted starters with the lobby environment", async () => {
    resetGameEnvironmentColumnCacheForTests();
    const insertedGames: any[] = [];
    let nextId = 100;
    const db = {
      execute: vi.fn(async () => []),
      select: () => ({ from: () => ({ where: async () => [] }) }),
      insert: () => ({
        values: (v: any) => {
          if (v && typeof v === "object" && "environment" in v) {
            insertedGames.push(v);
            return { returning: async () => [{ gameId: nextId++, ...v }] };
          }
          return Promise.resolve([]);
        },
      }),
    };
    const prior = process.env.MP_BOTS_ENABLED;
    process.env.MP_BOTS_ENABLED = "true";
    try {
      await ensureMultiplayerBots(db, "preview:deploy-preview-1--robits.netlify.app");
    } finally {
      if (prior === undefined) delete process.env.MP_BOTS_ENABLED;
      else process.env.MP_BOTS_ENABLED = prior;
    }
    expect(insertedGames.length).toBeGreaterThan(0);
    expect(
      insertedGames.every(
        (g) => g.environment === "preview:deploy-preview-1--robits.netlify.app"
      )
    ).toBe(true);
    resetGameEnvironmentColumnCacheForTests();
  });
});
