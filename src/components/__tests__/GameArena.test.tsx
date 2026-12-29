import React from "react";
import { act, render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import GameArena from "../GameArena";

const { navigateMock, authMock, battleProps } = vi.hoisted(() => ({
  navigateMock: vi.fn(),
  authMock: {
    isAuthenticated: false,
    user: null as any,
    token: null as string | null,
  },
  battleProps: [] as any[],
}));

vi.mock("react-router-dom", async (importOriginal) => ({
  ...await importOriginal<typeof import("react-router-dom")>(),
  useNavigate: () => navigateMock,
}));

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => authMock,
}));

const trackMock = vi.hoisted(() => vi.fn());
vi.mock("../../analytics", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../analytics")>(),
  track: trackMock,
}));

vi.mock("../BattleArena", () => ({
  default: (props: any) => {
    battleProps.push(props);
    return null;
  },
}));

describe("Arcade initialization and legacy campaign recovery", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    battleProps.length = 0;
    authMock.isAuthenticated = false;
    authMock.user = null;
    authMock.token = null;
    localStorage.clear();
    trackMock.mockClear();
    vi.unstubAllGlobals();
  });

  it("retains test mode and removes forceNew after creating a campaign", async () => {
    localStorage.setItem("guest_arcade_state", JSON.stringify({ turnCount: 8 }));

    render(
      <MemoryRouter initialEntries={["/arcade?test=true&forceNew=true"]}>
        <GameArena />
      </MemoryRouter>
    );

    await waitFor(() => expect(battleProps.at(-1)?.battle?.isTest).toBe(true));
    expect(navigateMock).toHaveBeenCalledWith(
      { pathname: "/arcade", search: "?test=true" },
      { replace: true }
    );
  });

  it("imports an authenticated legacy arcade campaign into local storage", async () => {
    authMock.isAuthenticated = true;
    authMock.user = { userId: "user-1", username: "Pilot" };
    authMock.token = "test-token";
    const legacyBattle = { turnCount: 6, playerRobot: { coins: 2 }, enemies: [] };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ gameState: legacyBattle }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/arcade"]}>
        <GameArena />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem("arcade_state_user-1") || "{}")).toEqual(legacyBattle);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/get-game-state/arcade"),
      { headers: { Authorization: "Bearer " + "test-token" } }
    );
    expect(battleProps.at(-1)?.battle).toEqual(legacyBattle);
  });
});

describe("arcade_completed analytics", () => {
  beforeEach(() => {
    battleProps.length = 0;
    authMock.isAuthenticated = false;
    authMock.user = null;
    authMock.token = null;
    localStorage.clear();
    trackMock.mockClear();
  });

  const completedBattle = {
    coinsToWin: 3,
    turnCount: 7,
    playerRobot: { coins: 3, position: { x: 1, y: 1 } },
    enemies: [{ coins: 1, position: { x: 2, y: 2 } }],
    coins: [{ x: 0, y: 0 }],
  };

  it("fires once for a restored finished arcade game", async () => {
    localStorage.setItem("guest_arcade_state", JSON.stringify(completedBattle));
    render(
      <MemoryRouter initialEntries={["/arcade"]}>
        <GameArena />
      </MemoryRouter>
    );
    await waitFor(() =>
      expect(trackMock).toHaveBeenCalledWith("arcade_completed", {
        won: true, turns: 7, bot_count: 1, player_coins: 3, authenticated: false,
      })
    );
    await act(async () => {});
    expect(
      trackMock.mock.calls.filter(([event]) => event === "arcade_completed")
    ).toHaveLength(1);
  });

  it("does not fire while the game is unfinished", async () => {
    localStorage.setItem("guest_arcade_state", JSON.stringify({
      ...completedBattle,
      playerRobot: { coins: 2, position: { x: 1, y: 1 } },
    }));
    render(
      <MemoryRouter initialEntries={["/arcade"]}>
        <GameArena />
      </MemoryRouter>
    );
    await waitFor(() => expect(battleProps.at(-1)?.battle?.turnCount).toBe(7));
    expect(
      trackMock.mock.calls.filter(([event]) => event === "arcade_completed")
    ).toHaveLength(0);
  });
});

describe("portal guest mode", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    battleProps.length = 0;
    authMock.isAuthenticated = false;
    authMock.user = null;
    authMock.token = null;
    localStorage.clear();
    trackMock.mockClear();
    vi.unstubAllGlobals();
  });

  it("lands a signed-in visitor in a guest match vs labeled bots, no analytics", async () => {
    authMock.isAuthenticated = true;
    authMock.user = { userId: "user-9", username: "Pilot" };
    authMock.token = "test-token";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/play"]}>
        <GameArena />
      </MemoryRouter>
    );

    await waitFor(() => expect(battleProps.at(-1)?.battle?.playerRobot?.name).toBe("GUEST_OP"));
    const props = battleProps.at(-1);
    expect(props.portalMode).toBe(true);
    expect(props.battle.playerRobot.id).toBe("guest-player");
    expect(props.battle.enemies).toHaveLength(3);
    expect(props.battle.enemies.every((e: any) => e.isBot === true)).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(trackMock).not.toHaveBeenCalled();
    expect(localStorage.getItem("guest_arcade_state")).toBeTruthy();
    expect(localStorage.getItem("arcade_state_user-9")).toBeNull();
  });

  it("quit in portal mode starts a new guest game instead of leaving", async () => {
    render(
      <MemoryRouter initialEntries={["/arcade?portal=1"]}>
        <GameArena />
      </MemoryRouter>
    );
    await waitFor(() => expect(battleProps.at(-1)?.portalMode).toBe(true));
    await act(async () => { battleProps.at(-1).onQuit(); });
    expect(navigateMock).not.toHaveBeenCalledWith("/");
    expect(battleProps.at(-1)?.battle?.turnCount).toBe(1);
  });
});
