import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PWAInstallCard from "./PWAInstallCard";
import { __resetPwaInstallStoreForTests } from "../pwa";

function setNavigator(patch: Record<string, unknown>) {
  for (const [key, value] of Object.entries(patch)) {
    Object.defineProperty(window.navigator, key, {
      value,
      configurable: true,
    });
  }
}

function dispatchPrompt(outcome: "accepted" | "dismissed") {
  const event = new Event("beforeinstallprompt", { cancelable: true }) as any;
  event.platforms = ["web"];
  event.prompt = vi.fn(async () => {});
  event.userChoice = Promise.resolve({ outcome, platform: "web" });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

describe("PWAInstallCard", () => {
  beforeEach(() => {
    __resetPwaInstallStoreForTests();
    delete (window as any).__robitsPwaInstallEvents;
    setNavigator({
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
      platform: "Win32",
      maxTouchPoints: 0,
      standalone: undefined,
      getInstalledRelatedApps: undefined,
    });
    window.matchMedia = vi.fn((query: string) => ({
      matches: query === "(display-mode: browser)",
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as any;
  });

  afterEach(() => {
    __resetPwaInstallStoreForTests();
  });

  it("always offers install in a browser tab, with the local badge clear", async () => {
    render(<PWAInstallCard />);
    const card = await screen.findByTestId("pwa-install-card");
    expect(card.getAttribute("data-pwa-environment")).toBe("local");
    expect(card.getAttribute("data-install-state")).toBe("manual");
    expect(screen.getByRole("heading", { name: /Install Robits Local as an app/i })).toBeTruthy();
    expect(screen.getByTestId("pwa-environment-badge").textContent).toContain("LOCAL");
    expect(screen.getByText(/not production Robits/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Show install steps/i }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("Robits Local");
    expect(dialog.textContent).toContain("LOCAL badge");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("uses beforeinstallprompt and keeps the card after dismissal", async () => {
    render(<PWAInstallCard />);
    await screen.findByTestId("pwa-install-card");
    const event = dispatchPrompt("dismissed");

    const install = await screen.findByRole("button", { name: /Install Robits Local/i });
    fireEvent.click(install);
    await waitFor(() => expect(event.prompt).toHaveBeenCalledOnce());
    expect((await screen.findByRole("status")).textContent).toContain(
      "You can install anytime"
    );
    // Dismissing the browser prompt never removes the entry point.
    expect(screen.getByTestId("pwa-install-card")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Show install steps/i })).toBeTruthy();
  });

  it("switches to Open when appinstalled fires", async () => {
    render(<PWAInstallCard />);
    await screen.findByTestId("pwa-install-card");
    act(() => {
      window.dispatchEvent(new Event("appinstalled"));
    });
    const open = await screen.findByRole("link", { name: /Open Robits Local/i });
    expect(open.getAttribute("href")).toBe("/?source=pwa-local-open");
    expect(screen.getByRole("heading", { name: /Robits Local is installed/i })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /How to open it/i }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("Open in app");
    expect(dialog.textContent).toContain("LOCAL badge");
  });

  it("shows iOS Share-sheet instructions inline and in the dialog", async () => {
    setNavigator({
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
      platform: "iPhone",
      maxTouchPoints: 5,
    });
    render(<PWAInstallCard />);
    expect(
      await screen.findByRole("heading", { name: /Add Robits Local to your Home Screen/i })
    ).toBeTruthy();
    expect(screen.getByText(/Tap Share, then Add to Home Screen/i)).toBeTruthy();
    expect(screen.getByText(/cannot tell whether the app is installed/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Show install steps/i }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("Add to Home Screen");
    expect(dialog.textContent).toContain("Open as Web App");
    expect(dialog.textContent).toContain("sign in again");
  });

  it("hides entirely when already running as the installed PWA", async () => {
    window.matchMedia = vi.fn((query: string) => ({
      matches: query === "(display-mode: standalone)",
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as any;
    render(<PWAInstallCard />);
    await waitFor(() =>
      expect(screen.queryByTestId("pwa-install-card")).toBeNull()
    );
  });
});
