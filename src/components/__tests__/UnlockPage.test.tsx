import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, } from "react-router-dom";
import UnlockPage from "../UnlockPage";
import { server } from "../../mocks/node";
import { createHandlers, createMockState } from "../../mocks/handlers";

const mockSetUser = vi.fn();
let mockUser: any = {
  userId: "u1", username: "NewBot", email: "new@example.com",
  isPremiumUser: false, accountUnlocked: false, unlockGateEnabled: true,
};
vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: mockUser, token: "test-token", isAuthenticated: true,
    isLoading: false, login: vi.fn(), logout: vi.fn(), setUser: mockSetUser,
  }),
}));

// Paid unlock is rollout stage 2; these tests cover the open state.
// Stage 0 (production default) disables checkout, covered in rollout.test.ts.
vi.mock("../../services/rollout", () => ({
  useRolloutFeature: () => true,
}));

const renderPage = (stateOverrides: any = {}, path = "/unlock") => {
  const state = createMockState({
    unlockGateEnabled: true, accountUnlocked: false, ...stateOverrides,
  });
  server.use(...createHandlers(state));
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/unlock" element={<UnlockPage />} />
        <Route path="/challenge/:id" element={<div>CHALLENGE DESTINATION</div>} />
        <Route path="/game/:id" element={<div>GAME DESTINATION</div>} />
        <Route path="/lobby" element={<div>LOBBY DESTINATION</div>} />
      </Routes>
    </MemoryRouter>
  );
  return state;
};

describe("UnlockPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUser = {
      userId: "u1", username: "NewBot", email: "new@example.com",
      isPremiumUser: false, accountUnlocked: false, unlockGateEnabled: true,
    };
  });

  it("locked account sees one-time $1.99 copy, arcade free, redeem form", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: /unlock multiplayer for \$1\.99, one time/i })).toBeTruthy();
    expect(screen.getByText(/not a subscription/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /unlock for \$1\.99 one time/i })).toBeTruthy();
    expect(screen.getByLabelText(/invite code/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: /arcade mode and the tutorial are free/i })).toBeTruthy();
  });

  it("redeeming a valid invite code unlocks, with no issue UI for non-admins", async () => {
    const state = renderPage();
    const input = await screen.findByLabelText(/invite code/i);
    fireEvent.change(input, { target: { value: "ROBIT-ABCD-EFGH-JKMN" } });
    fireEvent.click(screen.getByRole("button", { name: /redeem/i }));
    expect(await screen.findByRole("heading", { name: /account unlocked/i })).toBeTruthy();
    expect(state.accountUnlocked).toBe(true);
    expect(screen.queryByRole("button", { name: /issue/i })).toBeNull();
    expect(screen.queryByText(/invite friends free/i)).toBeNull();
  });

  it("reused invite code is rejected with an explanation", async () => {
    renderPage({ redeemedInviteCodes: ["ROBIT-ABCD-EFGH-JKMN"] });
    const input = await screen.findByLabelText(/invite code/i);
    fireEvent.change(input, { target: { value: "ROBIT-ABCD-EFGH-JKMN" } });
    fireEvent.click(screen.getByRole("button", { name: /redeem/i }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/already have been used/i);
  });

  it("unlocked non-admin sees no invite issuing on /unlock", async () => {
    mockUser = { ...mockUser, accountUnlocked: true };
    renderPage({ accountUnlocked: true });
    expect(await screen.findByRole("heading", { name: /account unlocked/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /issue/i })).toBeNull();
  });

  it("checkout success auto-returns to the validated challenge next", async () => {
    mockUser = { ...mockUser, accountUnlocked: true };
    renderPage(
      { accountUnlocked: true },
      "/unlock?checkout=success&next=%2Fchallenge%2FAbC123"
    );
    expect(await screen.findByText("CHALLENGE DESTINATION")).toBeTruthy();
  });

  it("redeeming an invite auto-returns to the match invite next", async () => {
    renderPage({}, "/unlock?next=%2Fgame%2F258");
    const input = await screen.findByLabelText(/invite code/i);
    fireEvent.change(input, { target: { value: "ROBIT-ABCD-EFGH-JKMN" } });
    fireEvent.click(screen.getByRole("button", { name: /redeem/i }));
    expect(await screen.findByText("GAME DESTINATION")).toBeTruthy();
  });

  it("unsafe next is ignored and unlocked page stays put", async () => {
    mockUser = { ...mockUser, accountUnlocked: true };
    renderPage(
      { accountUnlocked: true },
      "/unlock?checkout=success&next=https%3A%2F%2Fevil.example"
    );
    expect(await screen.findByRole("heading", { name: /account unlocked/i })).toBeTruthy();
    expect(screen.queryByText("CHALLENGE DESTINATION")).toBeNull();
  });

  it("checkout not configured is stated, not a dead button", async () => {
    renderPage({ unlockCheckoutConfigured: false });
    const button = await screen.findByRole("button", { name: /checkout not configured/i });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });
});
