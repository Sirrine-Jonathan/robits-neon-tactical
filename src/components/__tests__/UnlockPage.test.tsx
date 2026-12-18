import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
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

const renderPage = (stateOverrides: any = {}, path = "/unlock") => {
  const state = createMockState({
    unlockGateEnabled: true, accountUnlocked: false, ...stateOverrides,
  });
  server.use(...createHandlers(state));
  render(
    <MemoryRouter initialEntries={[path]}>
      <UnlockPage />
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
    expect(screen.getByLabelText(/friend invite code/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: /arcade mode and the tutorial are free/i })).toBeTruthy();
  });

  it("redeeming a valid invite code unlocks and shows invite issuing", async () => {
    const state = renderPage();
    const input = await screen.findByLabelText(/friend invite code/i);
    fireEvent.change(input, { target: { value: "ROBIT-ABCD-EFGH-JKMN" } });
    fireEvent.click(screen.getByRole("button", { name: /redeem/i }));
    expect(await screen.findByRole("heading", { name: /account unlocked/i })).toBeTruthy();
    expect(state.accountUnlocked).toBe(true);
    expect(screen.getByRole("button", { name: /issue my invite codes/i })).toBeTruthy();
  });

  it("reused invite code is rejected with an explanation", async () => {
    renderPage({ redeemedInviteCodes: ["ROBIT-ABCD-EFGH-JKMN"] });
    const input = await screen.findByLabelText(/friend invite code/i);
    fireEvent.change(input, { target: { value: "ROBIT-ABCD-EFGH-JKMN" } });
    fireEvent.click(screen.getByRole("button", { name: /redeem/i }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/already have been used/i);
  });

  it("unlocked account can issue its 5 invite links once", async () => {
    mockUser = { ...mockUser, accountUnlocked: true };
    const state = renderPage({ accountUnlocked: true });
    const issue = await screen.findByRole("button", { name: /issue my invite codes/i });
    fireEvent.click(issue);
    await waitFor(() => expect(state.issuedInviteCodes).toHaveLength(5));
    expect(await screen.findByText(/register\?invite=ROBIT-MOCK-AAAA-CODE/)).toBeTruthy();
  });

  it("checkout not configured is stated, not a dead button", async () => {
    renderPage({ unlockCheckoutConfigured: false });
    const button = await screen.findByRole("button", { name: /checkout not configured/i });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });
});
