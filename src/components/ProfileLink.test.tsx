import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ProfileLink from "./ProfileLink";
import CopyShareLinkButton from "./CopyShareLinkButton";

describe("ProfileLink", () => {
  it("links to the encoded profile route with an accessible name", () => {
    render(
      <MemoryRouter>
        <ProfileLink username="Mica Botworks" />
      </MemoryRouter>
    );
    const link = screen.getByRole("link", { name: "View Mica Botworks's profile" });
    expect(link.getAttribute("href")).toBe("/profile/Mica%20Botworks");
    expect(link.textContent).toBe("Mica Botworks");
  });
});

describe("CopyShareLinkButton", () => {
  it("copies the public share URL and announces Link copied", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<CopyShareLinkButton shareId="abc123XYZ_-9" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy Link" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Link copied"));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/game/abc123XYZ_-9`);
  });
});
