import { afterEach, describe, expect, it, vi } from "vitest";
import { isPortalLocation, isPortalMode, safeStorage } from "./portalMode";
import { pushToDataLayer } from "./utils/gtm";

describe("isPortalMode", () => {
  it("matches /play and /arcade?portal=1 only", () => {
    expect(isPortalMode("/play", "")).toBe(true);
    expect(isPortalMode("/arcade", "?portal=1")).toBe(true);
    expect(isPortalMode("/arcade", "")).toBe(false);
    expect(isPortalMode("/arcade", "?portal=0")).toBe(false);
    expect(isPortalMode("/lobby", "?portal=1")).toBe(false);
    expect(isPortalMode("/", "?portal=1")).toBe(false);
  });
});

describe("portal startup guards", () => {
  afterEach(() => {
    window.history.replaceState({}, "", "/");
    delete (window as any).dataLayer;
  });

  it("isPortalLocation reads the current location", () => {
    window.history.replaceState({}, "", "/play");
    expect(isPortalLocation()).toBe(true);
    window.history.replaceState({}, "", "/arcade?portal=1");
    expect(isPortalLocation()).toBe(true);
    window.history.replaceState({}, "", "/arcade");
    expect(isPortalLocation()).toBe(false);
  });

  it("pushToDataLayer queues nothing in portal mode", () => {
    window.history.replaceState({}, "", "/play");
    pushToDataLayer({ event: "game_started" });
    expect((window as any).dataLayer).toBeUndefined();
    window.history.replaceState({}, "", "/arcade");
    pushToDataLayer({ event: "game_started" });
    expect((window as any).dataLayer).toEqual([{ event: "game_started" }]);
  });
});

describe("safeStorage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("round-trips through localStorage when available", () => {
    safeStorage.setItem("k1", "v1");
    expect(safeStorage.getItem("k1")).toBe("v1");
    safeStorage.removeItem("k1");
    expect(safeStorage.getItem("k1")).toBeNull();
  });

  it("falls back to memory when localStorage throws (blocked iframe storage)", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => safeStorage.setItem("k2", "v2")).not.toThrow();
    expect(safeStorage.getItem("k2")).toBe("v2");
    expect(() => safeStorage.removeItem("k2")).not.toThrow();
    expect(safeStorage.getItem("k2")).toBeNull();
  });
});
