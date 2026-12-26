import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const state = vi.hoisted(() => ({
  consent: "unknown" as "unknown" | "granted" | "denied",
  privacySignal: false,
  setAnalyticsConsent: vi.fn(),
}));

vi.mock("../../analytics", () => ({
  CONSENT_CHANGE_EVENT: "robits:analytics-consent",
  analyticsConfigured: () => true,
  getAnalyticsConsent: () => state.consent,
  privacySignalOptOut: () => state.privacySignal,
  setAnalyticsConsent: state.setAnalyticsConsent,
  track: vi.fn(),
}));

import {
  AnalyticsConsentBanner,
  AnalyticsSettings,
} from "../AnalyticsConsent";

describe("analytics consent UI", () => {
  beforeEach(() => {
    state.consent = "unknown";
    state.privacySignal = false;
    state.setAnalyticsConsent.mockClear();
  });

  it("fresh/unknown: banner shows, toggle unchecked, sharing off until allowed", () => {
    render(
      <MemoryRouter>
        <AnalyticsConsentBanner />
        <AnalyticsSettings />
      </MemoryRouter>
    );
    const banner = screen.getByRole("region", { name: "Analytics consent" });
    expect(banner).toBeTruthy();
    // Non-game pages only (suppressed in game): sits at the bottom,
    // body padding reserved so page content can scroll clear.
    expect(banner.className).toContain("bottom-[calc(0.5rem+env(safe-area-inset-bottom))]");
    expect(banner.className).not.toContain("bottom-0");
    const toggle = screen.getByLabelText(
      "Share anonymous usage stats"
    ) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(
      screen.getByText("Sharing is off until you allow it on this device.")
    ).toBeTruthy();
  });

  it("granted on this device: no banner, toggle checked, status explains why", () => {
    state.consent = "granted";
    render(
      <MemoryRouter>
        <AnalyticsConsentBanner />
        <AnalyticsSettings />
      </MemoryRouter>
    );
    expect(screen.queryByRole("region", { name: "Analytics consent" })).toBeNull();
    const toggle = screen.getByLabelText(
      "Share anonymous usage stats"
    ) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    expect(
      screen.getByText("Sharing is on because you allowed it on this device.")
    ).toBeTruthy();
  });

  it("denied: no banner, toggle unchecked, sharing off", () => {
    state.consent = "denied";
    render(
      <MemoryRouter>
        <AnalyticsConsentBanner />
        <AnalyticsSettings />
      </MemoryRouter>
    );
    expect(screen.queryByRole("region", { name: "Analytics consent" })).toBeNull();
    expect(
      (screen.getByLabelText("Share anonymous usage stats") as HTMLInputElement)
        .checked
    ).toBe(false);
    expect(screen.getByText("Sharing is off on this device.")).toBeTruthy();
  });

  it("DNT/GPC: sharing off, toggle disabled with browser-signal status", () => {
    state.consent = "denied";
    state.privacySignal = true;
    render(<AnalyticsSettings />);
    const toggle = screen.getByLabelText(
      "Share anonymous usage stats"
    ) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(toggle.disabled).toBe(true);
    expect(
      screen.getByText(
        "Sharing is off because your browser sends Do Not Track or Global Privacy Control."
      )
    ).toBeTruthy();
  });

  it("toggle changes go through setAnalyticsConsent from settings", () => {
    render(<AnalyticsSettings />);
    fireEvent.click(screen.getByLabelText("Share anonymous usage stats"));
    expect(state.setAnalyticsConsent).toHaveBeenCalledWith(true, "settings");
  });
  it("in game: banner suppressed so it cannot cover Program/Cards sheets", () => {
    state.consent = "unknown";
    for (const path of ["/arcade", "/game/42"]) {
      const { unmount } = render(
        <MemoryRouter initialEntries={[path]}>
          <AnalyticsConsentBanner />
        </MemoryRouter>
      );
      expect(screen.queryByRole("region", { name: "Analytics consent" })).toBeNull();
      unmount();
    }
    expect(state.setAnalyticsConsent).not.toHaveBeenCalled();
  });
  it("tutorial: banner suppressed so it cannot cover the tutorial NEXT bar", () => {
    state.consent = "unknown";
    render(
      <MemoryRouter initialEntries={["/arcade?tutorial=0&forceNew=true"]}>
        <AnalyticsConsentBanner />
      </MemoryRouter>
    );
    expect(screen.queryByRole("region", { name: "Analytics consent" })).toBeNull();
    // Consent is untouched: it still shows after the tutorial.
    expect(state.setAnalyticsConsent).not.toHaveBeenCalled();
  });
});
