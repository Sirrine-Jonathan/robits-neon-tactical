import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MainMenuUI } from "../GameManager";

const { navigateMock, authMock } = vi.hoisted(() => ({
  navigateMock: vi.fn(),
  authMock: { user: null as any, token: null as string | null },
}));

vi.mock("react-router-dom", async (importOriginal) => ({
  ...await importOriginal<typeof import("react-router-dom")>(),
  useNavigate: () => navigateMock,
}));

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => authMock,
}));

vi.mock("../Nav", () => ({ default: () => null }));
vi.mock("../FeedbackButton", () => ({ default: () => null }));

describe("Arcade initialization settings", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    authMock.user = null;
    authMock.token = null;
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("passes the selected board size and coin target to Arcade", async () => {
    render(
      <MemoryRouter>
        <MainMenuUI isAuthenticated={false} />
      </MemoryRouter>
    );

    fireEvent.change(await screen.findByRole("slider", { name: "Arcade board size" }), {
      target: { value: "8" },
    });
    fireEvent.change(screen.getByRole("slider", { name: "Coins required to win" }), {
      target: { value: "17" },
    });
    // Hazard Protocols are open by default.
    const spawners = screen.getByRole("checkbox", { name: /Spawners \(Required\)/ }) as HTMLInputElement;
    expect(spawners.checked).toBe(true);
    expect(spawners.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: /Conveyors:/ }));
    fireEvent.click(screen.getByRole("button", { name: "INITIALIZE ARCADE MODE" }));

    const [destination] = navigateMock.mock.calls[0];
    const params = new URL(destination, "http://localhost").searchParams;
    expect(params.get("botCount")).toBe("3");
    expect(params.get("gridSize")).toBe("8");
    expect(params.get("coinsToWin")).toBe("17");
    expect(params.get("forceNew")).toBe("true");
    expect(params.get("turnSequencing")).toBe("INTERLEAVED");
    expect(params.get("enabledHazards")?.split(",")).not.toContain("CONVEYOR");
    expect(params.get("enabledHazards")?.split(",")).toContain("COIN_SPAWNER");
  });

  it("pitches account creation when logged out with no arcade game", async () => {
    render(
      <MemoryRouter>
        <MainMenuUI isAuthenticated={false} />
      </MemoryRouter>
    );
    expect(await screen.findByRole("heading", { name: /create an account/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "CREATE ACCOUNT" }));
    expect(navigateMock).toHaveBeenCalledWith("/register");
  });

  it("keeps continue prominent over the pitch with an active arcade game", async () => {
    localStorage.setItem("guest_arcade_state", JSON.stringify({
      turnCount: 3,
      enemies: [{ name: "Bot", coins: 1 }],
    }));
    render(
      <MemoryRouter>
        <MainMenuUI isAuthenticated={false} />
      </MemoryRouter>
    );
    const continueButton = await screen.findByRole("button", { name: /continue your arcade game/i });
    const pitchHeading = screen.getByRole("heading", { name: /create an account/i });
    expect(continueButton.compareDocumentPosition(pitchHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("detects an existing database arcade campaign", async () => {
    authMock.user = { userId: "user-1" };
    authMock.token = "test-token";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        exists: true,
        turn: 4,
        botCount: 1,
        botStats: [{ name: "Legacy Bot", coins: 2 }],
      }),
    }));

    render(
      <MemoryRouter>
        <MainMenuUI isAuthenticated />
      </MemoryRouter>
    );

    expect(await screen.findByText("Turn 4")).toBeTruthy();
    expect(await screen.findByText("Legacy Bot")).toBeTruthy();
  });

  it("never links to Classic from the dashboard", async () => {
    authMock.user = { userId: "user-1", username: "Somebody Else" };
    authMock.token = "test-token";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ exists: false, myGames: [] }),
    }));
    const { container } = render(
      <MemoryRouter>
        <MainMenuUI isAuthenticated />
      </MemoryRouter>
    );
    expect(await screen.findByRole("navigation", { name: "Dashboard" })).toBeTruthy();
    expect(container.querySelector('a[href="/classic"]')).toBeNull();
    expect(screen.queryByText(/classic/i)).toBeNull();
  });
});
