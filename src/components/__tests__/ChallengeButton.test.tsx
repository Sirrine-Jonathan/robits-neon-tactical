import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ChallengeButton from "../ChallengeButton";
import { server } from "../../mocks/node";
import { createHandlers, createMockState } from "../../mocks/handlers";

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

describe("ChallengeButton", () => {
  it("shows the challenge URL in a readonly field after creating", async () => {
    const state = createMockState();
    server.use(...createHandlers(state));
    render(
      <MemoryRouter>
        <ChallengeButton kind="multiplayer" gameId="AbC123xYz9Qq" />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole("button", { name: "Challenge someone" }));
    const field = await screen.findByLabelText("Challenge link") as HTMLInputElement;
    expect(field.readOnly).toBe(true);
    expect(field.value).toContain("/challenge/MockChallenge1");
    expect(screen.getByRole("button", { name: /Copy challenge link/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Share" })).toBeTruthy();
  });
});
