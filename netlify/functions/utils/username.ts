/** Username change rules, shared by the change-username endpoint and tests. */

export const USERNAME_COOLDOWN_MS = 10 * 24 * 60 * 60 * 1000;

const RESERVED = new Set([
  "admin", "administrator", "system", "robits", "support",
  "moderator", "mod", "hostbot", "guestbot", "bot",
]);

export function validateUsername(raw: unknown): { ok: true; username: string } | { ok: false; message: string } {
  if (typeof raw !== "string") return { ok: false, message: "Username is required." };
  const username = raw.trim();
  if (username.length < 3 || username.length > 24) {
    return { ok: false, message: "Username must be 3-24 characters." };
  }
  // Single spaces between words are allowed (e.g. "Mica Botworks",
  // "Douglas Botworks"); leading/trailing space is trimmed above and
  // consecutive spaces fail this pattern.
  if (!/^[A-Za-z0-9_-]+(?: [A-Za-z0-9_-]+)*$/.test(username)) {
    return { ok: false, message: "Username can only contain letters, numbers, underscores, hyphens, and single spaces between words." };
  }
  if (RESERVED.has(username.toLowerCase())) {
    return { ok: false, message: "That username is reserved." };
  }
  return { ok: true, username };
}

/** When the next change is allowed, or null if allowed now. First change is always allowed. */
export function nextUsernameChangeAt(changedAt: Date | string | null | undefined, now = new Date()): Date | null {
  if (!changedAt) return null;
  const next = new Date(new Date(changedAt).getTime() + USERNAME_COOLDOWN_MS);
  return next.getTime() > now.getTime() ? next : null;
}
