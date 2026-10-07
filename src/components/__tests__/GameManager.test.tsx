import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MainMenuUI } from "../GameManager";

const { navigateMock } = vi.hoisted(() => ({ navigateMock: vi.fn() }));

vi.mock("react-router-dom", async (importOriginal) => ({
  ...await importOriginal<typeof import("react-router-dom")>(),
  useNavigate: () => navigateMock,
}));

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ user: null, token: null }),
}));

vi.mock("../Nav", () => ({ default: () => null }));
vi.mock("../FeedbackButton", () => ({ default: () => null }));

describe("Arcade initialization settings", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    localStorage.clear();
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
    fireEvent.click(screen.getByRole("button", { name: "INITIALIZE ARCADE MODE" }));

    expect(navigateMock).toHaveBeenCalledWith(
      "/arcade?botCount=3&gridSize=8&coinsToWin=17"
    );
  });
});
