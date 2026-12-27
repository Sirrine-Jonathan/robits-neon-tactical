import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ChangelogModal from "../ChangelogModal";
import ChangelogGate from "../ChangelogGate";
import { LegalFooter } from "../LegalPages";
import {
  CHANGELOG_ENTRIES,
  CHANGELOG_SEEN_STORAGE_KEY,
  CURRENT_CHANGELOG_VERSION,
} from "../../changelog";

const { authMock } = vi.hoisted(() => ({
  authMock: {
    user: null as any,
    token: null as string | null,
    isAuthenticated: false,
    isLoading: false,
    login: () => {},
    logout: () => {},
    setUserCalls: [] as any[],
    setUser: (user: any) => {
      authMock.setUserCalls.push(user);
      authMock.user = user;
    },
  },
}));

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => authMock,
}));

const signedIn = (lastSeenChangelogVersion: number | null) => {
  authMock.user = {
    userId: "u1",
    username: "MockRobot",
    email: "mock@robits.test",
    isPremiumUser: false,
    lastSeenChangelogVersion,
  };
  authMock.token = "test-token";
  authMock.isAuthenticated = true;
};

const renderGate = (
  props: { hostname?: string; previewFlag?: boolean },
  initialEntry = "/lobby"
) =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/game/:gameId"
          element={<Link to="/lobby">Back to Lobby</Link>}
        />
        <Route path="/lobby" element={<div>Lobby page</div>} />
        <Route
          path="/login"
          element={<Link to="/lobby">Continue to Lobby</Link>}
        />
        <Route path="*" element={<div>Other page</div>} />
      </Routes>
      <ChangelogGate {...props} />
    </MemoryRouter>
  );

describe("ChangelogModal", () => {
  beforeEach(() => {
    authMock.user = null;
    authMock.token = null;
    authMock.isAuthenticated = false;
    authMock.setUserCalls = [];
    sessionStorage.clear();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("is an accessible dialog with headings, list, and past changes", () => {
    const onClose = vi.fn();
    render(
      <ChangelogModal
        isOpen
        onClose={onClose}
        entries={[CHANGELOG_ENTRIES[0]]}
      />
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(
      screen.getByRole("heading", { level: 2, name: /what's new in robits/i })
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { level: 3, name: CHANGELOG_ENTRIES[0].title })
    ).toBeTruthy();
    expect(screen.getAllByRole("listitem").length).toBe(
      CHANGELOG_ENTRIES[0].changes.length
    );
    // Focus lands inside the dialog on open.
    expect(dialog.contains(document.activeElement)).toBe(true);

    const past = screen.getByRole("button", { name: /see past changes/i });
    expect(past.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(past);
    expect(
      screen.getByRole("heading", {
        level: 3,
        name: CHANGELOG_ENTRIES[CHANGELOG_ENTRIES.length - 1].title,
      })
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /got it/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape", () => {
    const onClose = vi.fn();
    render(
      <ChangelogModal
        isOpen
        onClose={onClose}
        entries={[CHANGELOG_ENTRIES[0]]}
      />
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("ChangelogGate", () => {
  beforeEach(() => {
    authMock.user = null;
    authMock.token = null;
    authMock.isAuthenticated = false;
    authMock.setUserCalls = [];
    sessionStorage.clear();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("shows on production when unseen and marks seen on dismiss", () => {
    signedIn(null);
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    renderGate({ hostname: "robits.fun" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /got it/i }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as any[];
    expect(url).toBe("/.netlify/functions/changelog-seen");
    expect(JSON.parse(init.body)).toEqual({
      version: CURRENT_CHANGELOG_VERSION,
    });
    expect(authMock.setUserCalls[0].lastSeenChangelogVersion).toBe(
      CURRENT_CHANGELOG_VERSION
    );
  });

  it("signed out on production shows once and dismissal records localStorage", () => {
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    const first = renderGate({ hostname: "robits.fun" }, "/");
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /got it/i }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // Recorded on this device only; no server write signed out.
    expect(localStorage.getItem(CHANGELOG_SEEN_STORAGE_KEY)).toBe(
      String(CURRENT_CHANGELOG_VERSION)
    );
    expect(fetchMock).not.toHaveBeenCalled();
    first.unmount();

    // Next visit on this device: already seen, stays hidden.
    renderGate({ hostname: "robits.fun" }, "/");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("signed out queues on auth paths and shows on an ordinary page", () => {
    renderGate({ hostname: "robits.fun" }, "/login");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: /continue to lobby/i }));
    expect(screen.getByText("Lobby page")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("never shows already current, or on dev without preview", () => {
    const signedOutDev = renderGate({ hostname: "dev--robits.netlify.app" });
    expect(screen.queryByRole("dialog")).toBeNull();
    signedOutDev.unmount();

    signedIn(CURRENT_CHANGELOG_VERSION);
    const current = renderGate({ hostname: "robits.fun" });
    expect(screen.queryByRole("dialog")).toBeNull();
    current.unmount();

    signedIn(null);
    renderGate({ hostname: "dev--robits.netlify.app" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("preview on dev shows even when current and records nothing", () => {
    signedIn(CURRENT_CHANGELOG_VERSION);
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    renderGate({ hostname: "dev--robits.netlify.app", previewFlag: true });
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /got it/i }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(authMock.setUserCalls).toEqual([]);
    expect(localStorage.getItem(CHANGELOG_SEEN_STORAGE_KEY)).toBeNull();
  });

  it("preview signed out shows and records nothing in localStorage", () => {
    const fetchMock = vi.fn(async () => ({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    renderGate({ hostname: "robits.fun", previewFlag: true }, "/");
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /got it/i }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(localStorage.getItem(CHANGELOG_SEEN_STORAGE_KEY)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("queues mid-game and shows after reaching the lobby", () => {
    signedIn(null);
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true })));
    renderGate({ hostname: "robits.fun" }, "/game/AbC123");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: /back to lobby/i }));
    expect(screen.getByText("Lobby page")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});

describe("LegalFooter What's new", () => {
  beforeEach(() => {
    authMock.user = null;
    authMock.token = null;
    authMock.isAuthenticated = false;
    authMock.setUserCalls = [];
    sessionStorage.clear();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("signed-out visitors can open past changes from the footer", () => {
    render(
      <MemoryRouter>
        <LegalFooter />
      </MemoryRouter>
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /what's new/i }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    for (const entry of CHANGELOG_ENTRIES) {
      expect(
        screen.getByRole("heading", { level: 3, name: entry.title })
      ).toBeTruthy();
    }
    fireEvent.click(screen.getByRole("button", { name: /got it/i }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
