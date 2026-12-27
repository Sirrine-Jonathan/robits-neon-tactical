import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  CHANGELOG_ENTRIES,
  CHANGELOG_SEEN_STORAGE_KEY,
  CURRENT_CHANGELOG_VERSION,
  changelogGate,
  changelogPreviewFromSearch,
  clampChangelogVersionToMark,
  isActiveGamePath,
  isChangelogDeferredPath,
  isChangelogPreviewEnabled,
  isProductionHost,
  parseStoredChangelogVersion,
  unseenChangelogEntries,
} from "./changelog";
import {
  ensureChangelogColumn,
  fetchLastSeenChangelogVersion,
  markChangelogSeen,
  markNewAccountChangelogSeen,
  resetChangelogColumnCacheForTests,
} from "../netlify/functions/utils/changelog";

describe("changelog entries", () => {
  it("are newest first with unique monotonic versions", () => {
    const versions = CHANGELOG_ENTRIES.map((entry) => entry.version);
    expect(new Set(versions).size).toBe(versions.length);
    expect([...versions].sort((a, b) => b - a)).toEqual(versions);
    expect(CURRENT_CHANGELOG_VERSION).toBe(versions[0]);
  });

  it("version 4 is the 2026-12-26 release with accurate card copy", () => {
    const v4 = CHANGELOG_ENTRIES.find((entry) => entry.version === 4)!;
    expect(v4.date).toBe("2026-12-26");
    const text = v4.changes.join("\n");
    // Constant palette and the converted cards, in order.
    expect(text).toContain(
      "Constant moves are now Left, Forward, Right, and Stay."
    );
    expect(text).toContain(
      "Backward, Shoot, Shield, Blast, Mine, and Laser are cards"
    );
    expect(text).toContain("Magnet Pull collects every coin next to you.");
    // Disabled for release: never advertised to players.
    expect(text).not.toMatch(/Warp (Alpha|Beta|Gamma)/);
    expect(text).not.toContain("Forward 3");
    // No duplicated clause.
    expect(text.match(/lightning rerolls after lock-in/g)).toHaveLength(1);
  });

  it("CHANGELOG.md mirrors every entry exactly", () => {
    const md = readFileSync(join(process.cwd(), "CHANGELOG.md"), "utf8");
    for (const entry of CHANGELOG_ENTRIES) {
      expect(md).toContain(
        `### Version ${entry.version} - ${entry.date} - ${entry.title}`
      );
      for (const change of entry.changes) {
        expect(md).toContain(`- ${change}`);
      }
    }
  });

  it("each entry has a valid date, title, and changes", () => {
    for (const entry of CHANGELOG_ENTRIES) {
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(entry.date))).toBe(false);
      expect(entry.title.trim().length).toBeGreaterThan(0);
      expect(entry.changes.length).toBeGreaterThan(0);
      for (const change of entry.changes) {
        expect(change.trim().length).toBeGreaterThan(0);
      }
    }
  });
});

describe("unseenChangelogEntries", () => {
  it("pre-feature accounts (null) see only the newest entry", () => {
    expect(unseenChangelogEntries(null)).toEqual([CHANGELOG_ENTRIES[0]]);
    expect(unseenChangelogEntries(undefined)).toEqual([CHANGELOG_ENTRIES[0]]);
  });

  it("returns every entry newer than the last seen version", () => {
    const older = CHANGELOG_ENTRIES[CHANGELOG_ENTRIES.length - 1].version;
    expect(
      unseenChangelogEntries(older - 1).map((entry) => entry.version)
    ).toEqual(CHANGELOG_ENTRIES.map((entry) => entry.version));
    expect(
      unseenChangelogEntries(CURRENT_CHANGELOG_VERSION - 1).map(
        (entry) => entry.version
      )
    ).toEqual([CURRENT_CHANGELOG_VERSION]);
  });

  it("is empty once current (or beyond, after a rollback)", () => {
    expect(unseenChangelogEntries(CURRENT_CHANGELOG_VERSION)).toEqual([]);
    expect(unseenChangelogEntries(CURRENT_CHANGELOG_VERSION + 5)).toEqual([]);
  });
});

describe("isProductionHost / isActiveGamePath", () => {
  it("recognizes only the production hosts", () => {
    expect(isProductionHost("robits.fun")).toBe(true);
    expect(isProductionHost("www.robits.fun")).toBe(true);
    expect(isProductionHost("robits.netlify.app")).toBe(true);
    expect(isProductionHost("dev--robits.netlify.app")).toBe(false);
    expect(isProductionHost("deploy-preview-9--robits.netlify.app")).toBe(false);
    expect(isProductionHost("localhost")).toBe(false);
    expect(isProductionHost("robits.fun.evil.example")).toBe(false);
    expect(isProductionHost(null)).toBe(false);
  });

  it("queues on game views only", () => {
    expect(isActiveGamePath("/arcade")).toBe(true);
    expect(isActiveGamePath("/game/AbC123")).toBe(true);
    expect(isActiveGamePath("/lobby")).toBe(false);
    expect(isActiveGamePath("/")).toBe(false);
    expect(isActiveGamePath("/profile")).toBe(false);
  });

  it("also defers on auth, unlock, and challenge flows", () => {
    for (const pathname of [
      "/arcade",
      "/game/AbC123",
      "/login",
      "/register",
      "/forgot-password",
      "/reset-password",
      "/unlock",
      "/challenge/AbC123",
    ]) {
      expect(isChangelogDeferredPath(pathname)).toBe(true);
    }
    expect(isChangelogDeferredPath("/lobby")).toBe(false);
    expect(isChangelogDeferredPath("/")).toBe(false);
  });
});

describe("changelogGate", () => {
  const base = {
    isAuthenticated: true,
    lastSeenVersion: null as number | null,
    hostname: "robits.fun",
    pathname: "/lobby",
  };

  it("shows once on production for an unseen version and marks on dismiss", () => {
    const decision = changelogGate(base);
    expect(decision.action).toBe("show");
    expect(decision.entries).toEqual([CHANGELOG_ENTRIES[0]]);
    expect(decision.markSeenOnDismiss).toBe(true);
  });

  it("signed out on production shows once per version, marks localStorage", () => {
    // No stored version (first visit): only the newest entry.
    const first = changelogGate({ ...base, isAuthenticated: false });
    expect(first.action).toBe("show");
    expect(first.entries).toEqual([CHANGELOG_ENTRIES[0]]);
    expect(first.markSeenOnDismiss).toBe(false);
    expect(first.markLocalSeenOnDismiss).toBe(true);

    // Stored older version: every newer entry, still local only.
    const older = changelogGate({
      ...base,
      isAuthenticated: false,
      signedOutLastSeenVersion: CURRENT_CHANGELOG_VERSION - 1,
    });
    expect(older.entries.map((entry) => entry.version)).toEqual([
      CURRENT_CHANGELOG_VERSION,
    ]);
    expect(older.markLocalSeenOnDismiss).toBe(true);

    // Already dismissed this version on this device: hidden.
    expect(
      changelogGate({
        ...base,
        isAuthenticated: false,
        signedOutLastSeenVersion: CURRENT_CHANGELOG_VERSION,
      }).action
    ).toBe("hide");

    // Signed in ignores the local value entirely (DB decides).
    const signedIn = changelogGate({
      ...base,
      signedOutLastSeenVersion: CURRENT_CHANGELOG_VERSION,
    });
    expect(signedIn.action).toBe("show");
    expect(signedIn.markSeenOnDismiss).toBe(true);
    expect(signedIn.markLocalSeenOnDismiss).toBe(false);
  });

  it("signed out queues on game/auth/challenge paths like signed in", () => {
    for (const pathname of [
      "/arcade",
      "/game/AbC123",
      "/login",
      "/register",
      "/forgot-password",
      "/reset-password",
      "/unlock",
      "/challenge/AbC123",
    ]) {
      expect(
        changelogGate({ ...base, isAuthenticated: false, pathname }).action
      ).toBe("queue");
    }
    expect(
      changelogGate({ ...base, isAuthenticated: false, pathname: "/" }).action
    ).toBe("show");
  });

  it("preview shows signed out and marks nothing anywhere", () => {
    const decision = changelogGate({
      ...base,
      isAuthenticated: false,
      signedOutLastSeenVersion: CURRENT_CHANGELOG_VERSION,
      preview: true,
      pathname: "/",
    });
    expect(decision.action).toBe("show");
    expect(decision.entries).toEqual([CHANGELOG_ENTRIES[0]]);
    expect(decision.markSeenOnDismiss).toBe(false);
    expect(decision.markLocalSeenOnDismiss).toBe(false);
    // Preview on production never marks seen either.
    const signedInPreview = changelogGate({ ...base, preview: true });
    expect(signedInPreview.markSeenOnDismiss).toBe(false);
    expect(signedInPreview.markLocalSeenOnDismiss).toBe(false);
  });

  it("never shows on dev/preview/local without the preview flag", () => {
    for (const hostname of [
      "dev--robits.netlify.app",
      "deploy-preview-9--robits.netlify.app",
      "localhost",
    ]) {
      expect(changelogGate({ ...base, hostname }).action).toBe("hide");
      // Signed out too: dev/local never shows or records.
      const signedOut = changelogGate({
        ...base,
        hostname,
        isAuthenticated: false,
      });
      expect(signedOut.action).toBe("hide");
      expect(signedOut.markLocalSeenOnDismiss).toBe(false);
    }
  });

  it("preview shows on dev even when current, and never marks seen", () => {
    const decision = changelogGate({
      ...base,
      hostname: "dev--robits.netlify.app",
      lastSeenVersion: CURRENT_CHANGELOG_VERSION,
      preview: true,
    });
    expect(decision.action).toBe("show");
    expect(decision.entries).toEqual([CHANGELOG_ENTRIES[0]]);
    expect(decision.markSeenOnDismiss).toBe(false);
  });

  it("hides once the current version was seen (new accounts start current)", () => {
    expect(
      changelogGate({ ...base, lastSeenVersion: CURRENT_CHANGELOG_VERSION })
        .action
    ).toBe("hide");
  });

  it("queues mid-game instead of interrupting, in preview too", () => {
    for (const pathname of ["/arcade", "/game/AbC123"]) {
      expect(changelogGate({ ...base, pathname }).action).toBe("queue");
      expect(
        changelogGate({
          ...base,
          pathname,
          hostname: "dev--robits.netlify.app",
          preview: true,
        }).action
      ).toBe("queue");
    }
    expect(changelogGate({ ...base, pathname: "/lobby" }).action).toBe("show");
  });
});

describe("parseStoredChangelogVersion", () => {
  it("parses a stored version and treats junk as unseen (null)", () => {
    expect(CHANGELOG_SEEN_STORAGE_KEY).toBe(
      "robits_last_seen_changelog_version"
    );
    expect(parseStoredChangelogVersion("4")).toBe(4);
    expect(parseStoredChangelogVersion("0")).toBe(0);
    expect(parseStoredChangelogVersion(null)).toBeNull();
    expect(parseStoredChangelogVersion(undefined)).toBeNull();
    expect(parseStoredChangelogVersion("")).toBeNull();
    expect(parseStoredChangelogVersion("  ")).toBeNull();
    expect(parseStoredChangelogVersion("nope")).toBeNull();
    expect(parseStoredChangelogVersion("-1")).toBeNull();
    expect(parseStoredChangelogVersion("1.5")).toBeNull();
  });
});

describe("preview flag parsing", () => {
  it("reads the query flag and leaves silence as null", () => {
    expect(changelogPreviewFromSearch("?changelogPreview=1")).toBe(true);
    expect(changelogPreviewFromSearch("?changelogPreview=true")).toBe(true);
    expect(changelogPreviewFromSearch("?changelogPreview=0")).toBe(false);
    expect(changelogPreviewFromSearch("?tutorial=0")).toBeNull();
    expect(changelogPreviewFromSearch("")).toBeNull();
    expect(changelogPreviewFromSearch(null)).toBeNull();
  });

  it("query beats env/session; env and session each enable", () => {
    expect(isChangelogPreviewEnabled({ envFlag: "true" })).toBe(true);
    expect(isChangelogPreviewEnabled({ sessionFlag: true })).toBe(true);
    expect(isChangelogPreviewEnabled({})).toBe(false);
    expect(
      isChangelogPreviewEnabled({ envFlag: "true", search: "?changelogPreview=0" })
    ).toBe(false);
  });
});

describe("clampChangelogVersionToMark", () => {
  it("clamps to the deployed version and rejects junk", () => {
    expect(clampChangelogVersionToMark(CURRENT_CHANGELOG_VERSION)).toBe(
      CURRENT_CHANGELOG_VERSION
    );
    expect(clampChangelogVersionToMark(CURRENT_CHANGELOG_VERSION + 99)).toBe(
      CURRENT_CHANGELOG_VERSION
    );
    expect(clampChangelogVersionToMark(1)).toBe(1);
    expect(clampChangelogVersionToMark(0)).toBeNull();
    expect(clampChangelogVersionToMark(-2)).toBeNull();
    expect(clampChangelogVersionToMark(1.5)).toBeNull();
    expect(clampChangelogVersionToMark("nope")).toBeNull();
    expect(clampChangelogVersionToMark(undefined)).toBeNull();
  });
});

describe("server changelog utils", () => {
  const fakeDb = (responses: any[]) => {
    const statements: string[] = [];
    return {
      statements,
      execute: vi.fn(async (query: any) => {
        statements.push(JSON.stringify(query));
        return responses.length > 0 ? responses.shift() : [];
      }),
    };
  };

  it("ensure adds the column idempotently and caches", async () => {
    resetChangelogColumnCacheForTests();
    const db = fakeDb([]);
    await ensureChangelogColumn(db);
    await ensureChangelogColumn(db);
    expect(db.execute).toHaveBeenCalledTimes(1);
    expect(db.statements.join("\n")).toContain(
      "ADD COLUMN IF NOT EXISTS last_seen_changelog_version"
    );
    resetChangelogColumnCacheForTests();
  });

  it("ensure clears the cache on failure so the next request retries", async () => {
    resetChangelogColumnCacheForTests();
    const failing = {
      execute: vi.fn(async () => {
        throw new Error("db down");
      }),
    };
    await expect(ensureChangelogColumn(failing)).rejects.toThrow("db down");
    const ok = fakeDb([]);
    await expect(ensureChangelogColumn(ok)).resolves.toBeUndefined();
    expect(ok.execute).toHaveBeenCalledTimes(1);
    resetChangelogColumnCacheForTests();
  });

  it("fetch returns the stored version or null", async () => {
    resetChangelogColumnCacheForTests();
    const seen = fakeDb([[], [{ last_seen_changelog_version: 2 }]]);
    await expect(fetchLastSeenChangelogVersion(seen, "u1")).resolves.toBe(2);
    const unseen = fakeDb([[{ last_seen_changelog_version: null }]]);
    await expect(fetchLastSeenChangelogVersion(unseen, "u1")).resolves.toBeNull();
    resetChangelogColumnCacheForTests();
  });

  it("mark only moves forward, clamped, and rejects junk without writing", async () => {
    resetChangelogColumnCacheForTests();
    const db = fakeDb([
      [],
      [{ last_seen_changelog_version: CURRENT_CHANGELOG_VERSION }],
    ]);
    await expect(
      markChangelogSeen(db, "u1", CURRENT_CHANGELOG_VERSION + 99)
    ).resolves.toBe(CURRENT_CHANGELOG_VERSION);
    expect(db.statements.join("\n")).toContain("greatest(coalesce(");
    const callsBefore = db.execute.mock.calls.length;
    await expect(markChangelogSeen(db, "u1", "nope")).resolves.toBeNull();
    expect(db.execute.mock.calls.length).toBe(callsBefore);
    resetChangelogColumnCacheForTests();
  });

  it("new accounts are stamped with the current version", async () => {
    resetChangelogColumnCacheForTests();
    const db = fakeDb([
      [],
      [{ last_seen_changelog_version: CURRENT_CHANGELOG_VERSION }],
    ]);
    await expect(markNewAccountChangelogSeen(db, "u1")).resolves.toBe(
      CURRENT_CHANGELOG_VERSION
    );
    resetChangelogColumnCacheForTests();
  });
});
