import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { TermsPage, PrivacyPage, RefundsPage, SupportPage, LegalFooter, SUPPORT_EMAIL } from "../LegalPages";

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({
    user: null, token: null, isAuthenticated: false,
    isLoading: false, login: vi.fn(), logout: vi.fn(), setUser: vi.fn(),
  }),
}));

const renderPage = (ui: React.ReactElement) =>
  render(<MemoryRouter>{ui}</MemoryRouter>);

describe("LegalPages", () => {
  it("terms state stage 2 unlock, grandfathered accounts, entity, descriptor, 13+ rule, and support email", () => {
    renderPage(<TermsPage />);
    expect(screen.getByRole("heading", { level: 1, name: /terms of service/i })).toBeTruthy();
    expect(screen.getByText(/Effective date: December 21, 2026/i)).toBeTruthy();
    expect(screen.getAllByText(/Sirrine Games LLC, doing business as Robits/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/descriptor ROBITS/i)).toBeTruthy();
    expect(screen.getByText(/Utah sales tax/i)).toBeTruthy();
    expect(screen.getByText(/grandfathered/i)).toBeTruthy();
    expect(screen.getByText(/one-time \$1\.99 purchase \(not a subscription\)/i)).toBeTruthy();
    expect(screen.getByText(/at least 13 years old/i)).toBeTruthy();
    expect(screen.getAllByRole("link", { name: SUPPORT_EMAIL }).length).toBeGreaterThan(0);
    expect(SUPPORT_EMAIL).toBe("sirrineprogramming@gmail.com");
    expect(screen.getByText(/governed by the laws of the State of Utah/i)).toBeTruthy();
  });

  it("privacy covers processors, deletion, and consent-gated PostHog US analytics", () => {
    renderPage(<PrivacyPage />);
    expect(screen.getByRole("heading", { level: 1, name: /privacy policy/i })).toBeTruthy();
    expect(screen.getByText(/do not sell personal data/i)).toBeTruthy();
    expect(screen.getByText(/Deleted player/)).toBeTruthy();
    expect(screen.getByText(/Effective date: December 21, 2026/i)).toBeTruthy();
    expect(screen.getAllByText(/PostHog \(US cloud\)/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/only with your consent/i)).toBeTruthy();
    expect(screen.getAllByText(/random anonymous identifier/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/no autocapture and no session replay/i)).toBeTruthy();
  });

  it("refunds cover $1.99 unlock, broken unlocks, and revocation", () => {
    renderPage(<RefundsPage />);
    expect(screen.getByRole("heading", { level: 1, name: /refund policy/i })).toBeTruthy();
    expect(screen.getByText(/Effective date: December 21, 2026/i)).toBeTruthy();
    expect(screen.getByText(/\$1\.99 one-time digital purchase/i)).toBeTruthy();
    expect(screen.queryByText(/within 30 days/i)).toBeNull();
    expect(screen.getByText(/unlock is revoked when the refund is issued/i)).toBeTruthy();
  });

  it("footer links to terms, privacy, support and developers, with no refunds link", () => {
    renderPage(<LegalFooter />);
    expect(screen.getByRole("link", { name: "Terms" }).getAttribute("href")).toBe("/terms");
    expect(screen.getByRole("link", { name: "Privacy" }).getAttribute("href")).toBe("/privacy");
    expect(screen.queryByRole("link", { name: "Refunds" })).toBeNull();
    expect(screen.getByRole("link", { name: "Support" }).getAttribute("href")).toBe("/support");
    expect(screen.getByRole("link", { name: "Developers" }).getAttribute("href")).toBe("/developers");
  });

  it("support page links to refunds and developer documentation", () => {
    renderPage(<SupportPage />);
    expect(screen.getByRole("heading", { level: 1, name: /support/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: SUPPORT_EMAIL }).getAttribute("href")).toBe(`mailto:${SUPPORT_EMAIL}`);
    expect(screen.getAllByRole("link", { name: /refund policy/i })[0].getAttribute("href")).toBe("/refunds");
    expect(screen.getByRole("link", { name: /developer documentation/i }).getAttribute("href")).toBe("/developers");
  });

  it("footer What's new opens past changes without any modal by default", () => {
    renderPage(<LegalFooter />);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /what's new/i }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: /what's new in robits/i })).toBeTruthy();
  });
});
