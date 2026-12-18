import React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import AdminInviteCodes from "../Admin/AdminInviteCodes";
import { server } from "../../mocks/node";
import { createHandlers, createMockState } from "../../mocks/handlers";
import { issueInviteCodes } from "../../services/accountUnlock";

describe("AdminInviteCodes", () => {
  it("admin issues a batch, sees copyable links, can issue another batch", async () => {
    const state = createMockState({ isAdminUser: true, accountUnlocked: true });
    server.use(...createHandlers(state));
    render(<AdminInviteCodes />);
    fireEvent.click(await screen.findByRole("button", { name: /issue invite links/i }));
    await waitFor(() => expect(state.issuedInviteCodes).toHaveLength(5));
    expect(await screen.findByText(/register\?invite=ROBIT-MOCK-AAAA-CODA/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /copy all links/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /issue another batch/i }));
    await waitFor(() => expect(state.issuedInviteCodes).toHaveLength(10));
  });

  it("non-admin issue attempt is rejected admin_only", async () => {
    const state = createMockState({ isAdminUser: false, accountUnlocked: true });
    server.use(...createHandlers(state));
    await expect(issueInviteCodes(5)).rejects.toThrow(/only the robits admin/i);
    expect(state.issuedInviteCodes).toHaveLength(0);
  });
});
