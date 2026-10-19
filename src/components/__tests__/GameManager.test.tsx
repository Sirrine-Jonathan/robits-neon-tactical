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
    fireEvent.change(screen.getByRole("combobox", { name: "Turn sequencing" }), {
      target: { value: "INTERLEAVED" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Hazard Protocols/ }));
    const spawners = screen.getByRole("checkbox", { name: "Spawners (Required)" }) as HTMLInputElement;
    expect(spawners.checked).toBe(true);
    expect(spawners.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Conveyors" }));
    fireEvent.click(screen.getByRole("button", { name: "INITIALIZE ARCADE MODE" }));

    const [destination] = navigateMock.mock.calls[0];
    const params = new URL(destination, "http://localhost").searchParams;
    expect(params.get("botCount")).toBe("3");
    expect(params.get("gridSize")).toBe("8");
    expect(params.get("coinsToWin")).toBe("17");
    expect(params.get("turnSequencing")).toBe("INTERLEAVED");
    expect(params.get("enabledHazards")?.split(",")).not.toContain("CONVEYOR");
    expect(params.get("enabledHazards")?.split(",")).toContain("COIN_SPAWNER");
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
});
