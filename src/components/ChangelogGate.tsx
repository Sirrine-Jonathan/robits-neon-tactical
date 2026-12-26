import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import ChangelogModal from "./ChangelogModal";
import {
  changelogGate,
  changelogPreviewFromSearch,
  isChangelogPreviewEnabled,
} from "../changelog";

/**
 * Automatic What's new announcement. The decision itself lives in
 * src/changelog.ts (changelogGate); this component wires it to
 * auth, routing, and the mark-seen endpoint:
 *
 * - production + signed in + unseen version: show once, queued
 *   while an active game is on screen (/arcade, /game/*) and
 *   shown when the player reaches the lobby or another non-game
 *   page;
 * - dismissal closes immediately and records the shown version
 *   server-side; if that request fails the modal stays closed
 *   for this session and returns on a later sign-in, because the
 *   database still says unseen;
 * - dev/preview shows nothing unless the preview flag is on
 *   (VITE_CHANGELOG_PREVIEW on dev/preview contexts only, or
 *   ?changelogPreview=1, sticky for the tab session so it
 *   survives navigating out of a queued game), and a preview
 *   dismissal records nothing.
 */

const PREVIEW_SESSION_KEY = "robits_changelog_preview";

const readSessionPreview = (): boolean => {
  try {
    return sessionStorage.getItem(PREVIEW_SESSION_KEY) === "1";
  } catch {
    return false;
  }
};

interface ChangelogGateProps {
  /** Test seams; the app uses the real host and build-time flag. */
  hostname?: string;
  previewFlag?: boolean;
}

const ChangelogGate: React.FC<ChangelogGateProps> = ({
  hostname,
  previewFlag,
}) => {
  const { user, token, isAuthenticated, isLoading, setUser } = useAuth();
  const { pathname, search } = useLocation();
  const [sessionPreview, setSessionPreview] = useState(readSessionPreview);
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  // ?changelogPreview=1 sticks for the tab session (the queue
  // test navigates from a game to the lobby, dropping the query);
  // ?changelogPreview=0 clears it.
  useEffect(() => {
    const fromSearch = changelogPreviewFromSearch(search);
    if (fromSearch === null) return;
    setSessionPreview(fromSearch);
    try {
      if (fromSearch) sessionStorage.setItem(PREVIEW_SESSION_KEY, "1");
      else sessionStorage.removeItem(PREVIEW_SESSION_KEY);
    } catch {
      // Session storage unavailable; the query still applies here.
    }
  }, [search]);

  const preview =
    previewFlag ??
    isChangelogPreviewEnabled({
      envFlag: (import.meta as any).env?.VITE_CHANGELOG_PREVIEW,
      search,
      sessionFlag: sessionPreview,
    });

  const decision = changelogGate({
    isAuthenticated,
    lastSeenVersion: user?.lastSeenChangelogVersion,
    hostname:
      hostname ??
      (typeof window !== "undefined" ? window.location.hostname : ""),
    pathname,
    preview,
  });

  const shownVersion = decision.entries[0]?.version;
  // Preview must work signed out too (docs promise
  // ?changelogPreview=1 shows it); only the production
  // announcement is tied to a signed-in user.
  const currentKey = shownVersion
    ? `${user?.userId ?? "preview"}:${shownVersion}`
    : null;

  if (
    isLoading ||
    decision.action !== "show" ||
    !currentKey ||
    dismissedKey === currentKey
  ) {
    return null;
  }

  const handleClose = () => {
    setDismissedKey(currentKey);
    if (!decision.markSeenOnDismiss || !user || !token || !shownVersion) {
      return;
    }
    setUser({ ...user, lastSeenChangelogVersion: shownVersion });
    fetch("/.netlify/functions/changelog-seen", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ version: shownVersion }),
    }).catch((error) => {
      console.error(
        "Could not record changelog dismissal; it will show again next sign-in.",
        error
      );
    });
  };

  return (
    <ChangelogModal isOpen entries={decision.entries} onClose={handleClose} />
  );
};

export default ChangelogGate;
