import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ChallengePage from "../ChallengePage";
import { server } from "../../mocks/node";
import { createHandlers, createMockState, mockChallenge } from "../../mocks/handlers";

let mockAuth: any = {
  user: {
    userId: "u1", username: "MockRobot", email: "mock@robits.test",
    isPremiumUser: false, accountUnlocked: true, unlockGateEnabled: true,
  },
  token: "test-token",
  isAuthenticated: true,
  isLoading: false,
};
vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ ...mockAuth, login: vi.fn(), logout: vi.fn(), setUser: vi.fn() }),
}));

const renderPage = (stateOverrides: any = {}) => {
  const state = createMockState(stateOverrides);
  server.use(...createHandlers(state));
  render(
    <MemoryRouter initialEntries={["/challenge/MockChallenge1"]}>
      <Routes>
        <Route path="/challenge/:challengeId" element={<ChallengePage />} />
      </Routes>
    </MemoryRouter>
  );
  return state;
};

describe("ChallengePage recipient states", () => {
  beforeEach(() => {
    mockAuth = {
      user: {
        userId: "u1", username: "MockRobot", email: "mock@robits.test",
        isPremiumUser: false, accountUnlocked: true, unlockGateEnabled: true,
      },
      token: "test-token",
      isAuthenticated: true,
      isLoading: false,
    };
  });

  it("signed-in arcade recipient sees board, target, bot label, and accept", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: /Challenger challenges you/i })).toBeTruthy();
    expect(screen.getByRole("grid")).toBeTruthy();
    expect(screen.getByText(/Target to beat:/i)).toBeTruthy();
    expect(screen.getByText("BOT")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Accept: beat 2 coins/i })).toBeTruthy();
  });

  it("logged-out recipient is routed to login/register returning to the challenge", async () => {
    mockAuth = { user: null, token: null, isAuthenticated: false, isLoading: false };
    renderPage();
    const login = await screen.findByRole("link", { name: /Log in/i });
    expect(login.getAttribute("href")).toBe(
      "/login?next=%2Fchallenge%2FMockChallenge1"
    );
    expect(screen.getByRole("link", { name: /Create account/i }).getAttribute("href")).toBe(
      "/register?next=%2Fchallenge%2FMockChallenge1"
    );
  });

  it("arcade-only account plays arcade but is sent to unlock for multiplayer", async () => {
    mockAuth.user = { ...mockAuth.user, accountUnlocked: false };
    renderPage({
      challenge: mockChallenge({
        kind: "multiplayer",
        targetGamePublicId: "ChallengeGame1",
        targetGameStatus: "waiting",
        seatsOpen: 1,
      }),
    });
    const unlock = await screen.findByRole("link", { name: /Unlock multiplayer/i });
    expect(unlock.getAttribute("href")).toBe(
      "/unlock?next=%2Fchallenge%2FMockChallenge1"
    );
    expect(screen.getByRole("link", { name: /Play arcade instead/i })).toBeTruthy();
  });

  it("expired challenge shows the result and a fresh game action", async () => {
    renderPage({
      challenge: mockChallenge({
        status: "expired",
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      }),
    });
    expect(await screen.findByText(/This challenge has expired/i)).toBeTruthy();
    expect(screen.getByText(/Final standings/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Start a fresh game/i })).toBeTruthy();
  });

  it("full and started multiplayer challenges explain and offer a fresh game", async () => {
    renderPage({
      challenge: mockChallenge({
        kind: "multiplayer", status: "accepted", seatsOpen: 0,
        targetGameStatus: "waiting",
      }),
    });
    expect(await screen.findByText(/That match is full/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Start a fresh game/i })).toBeTruthy();
  });

  it("unknown challenge id shows not-found with a way to play", async () => {
    renderPage({ challenge: null });
    expect(await screen.findByRole("heading", { name: /Challenge not found/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Play arcade/i })).toBeTruthy();
  });
});
