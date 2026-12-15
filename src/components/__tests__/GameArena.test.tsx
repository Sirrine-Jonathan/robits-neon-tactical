import React from "react";
import { render, waitFor } from "@testing-library/react";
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
