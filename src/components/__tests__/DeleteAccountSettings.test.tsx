import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import DeleteAccountSettings from "../DeleteAccountSettings";
import { server } from "../../mocks/node";
import { createHandlers, createMockState } from "../../mocks/handlers";

describe("DeleteAccountSettings", () => {
  it("requires the exact callsign before enabling deletion", async () => {
    const state = createMockState();
    server.use(...createHandlers(state));
    const onDeleted = vi.fn();
    render(
      <DeleteAccountSettings token="test-token" username="MockRobot" onDeleted={onDeleted} />
    );

    expect(screen.getByText(/danger zone/i)).toBeTruthy();
    expect(screen.getByText(/not refunded automatically/i)).toBeTruthy();
    const button = screen.getByRole("button", { name: /delete my account/i }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);

    const input = screen.getByLabelText(/type your callsign/i);
    fireEvent.change(input, { target: { value: "mockrobot" } });
    expect(button.disabled).toBe(true);

    fireEvent.change(input, { target: { value: "MockRobot" } });
    expect(button.disabled).toBe(false);
    fireEvent.click(button);

    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect(state.accountDeleted).toBe(true);
    expect(state.calls).toContain("delete-account");
  });
});
