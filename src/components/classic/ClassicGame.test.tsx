import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ClassicGame from "./ClassicGame";

const { navigateMock, authMock } = vi.hoisted(() => ({
  navigateMock: vi.fn(),
  authMock: {
    user: { username: "Enirrisky" } as { username: string } | null,
    token: "test-token" as string | null,
    isAuthenticated: true,
  },
}));

vi.mock("react-router-dom", async (importOriginal) => ({
  ...await importOriginal<typeof import("react-router-dom")>(),
  useNavigate: () => navigateMock,
}));

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => authMock,
}));

describe("ClassicGame", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    authMock.user = { username: "Somebody Else" };
    authMock.token = "test-token";
    authMock.isAuthenticated = true;
    localStorage.clear();
  });

  it("plays a full round: program five registers, lock in, playback, next round", async () => {
    render(
      <MemoryRouter>
        <ClassicGame />
      </MemoryRouter>
    );
    expect(
      await screen.findByRole("heading", { name: "Classic" })
    ).toBeTruthy();
    const hand = screen.getByRole("group", {
      name: "Your hand of program cards",
    });
    const cards = within(hand).getAllByRole("button");
    expect(cards).toHaveLength(9);
    for (let i = 0; i < 5; i++) fireEvent.click(cards[i]);
    const lockIn = screen.getByRole("button", { name: "Lock in program" });
    expect((lockIn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(lockIn);
    fireEvent.click(
      await screen.findByRole("button", { name: "Skip playback" })
    );
    expect(screen.getByText(/Full round log/)).toBeTruthy();
    fireEvent.click(
      await screen.findByRole("button", { name: /Program round 2/ })
    );
    expect(
      await screen.findByRole("heading", { name: /Program round 2/ })
    ).toBeTruthy();
  }, 30000);

  it("plays signed out: anyone who knows the path can play", async () => {
    authMock.user = null;
    authMock.token = null;
    authMock.isAuthenticated = false;
    render(
      <MemoryRouter>
        <ClassicGame />
      </MemoryRouter>
    );
    expect(
      await screen.findByRole("heading", { name: "Classic" })
    ).toBeTruthy();
    const hand = screen.getByRole("group", {
      name: "Your hand of program cards",
    });
    expect(within(hand).getAllByRole("button")).toHaveLength(9);
    expect(navigateMock).not.toHaveBeenCalled();
  });
});
