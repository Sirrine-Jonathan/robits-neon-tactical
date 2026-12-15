/**
 * Email preference helpers. Verification is optional in Robits:
 * unverified accounts keep full access, but game update emails are
 * only ever sent to a verified address that opted in.
 */

export const EMAIL_UPDATES_STORAGE_KEY = "robits_email_updates_enabled";

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/** The one gate any future update-email sender must apply. */
export function canReceiveEmailUpdates(opts: {
  emailVerified: boolean | null;
  emailUpdatesEnabled: boolean;
}): boolean {
  return opts.emailVerified === true && opts.emailUpdatesEnabled;
}

export function readLocalEmailUpdates(): boolean {
  try {
    return localStorage.getItem(EMAIL_UPDATES_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function writeLocalEmailUpdates(enabled: boolean): void {
  try {
    localStorage.setItem(EMAIL_UPDATES_STORAGE_KEY, String(enabled));
  } catch {
    // Private mode etc.; server value still applies when available.
  }
}
