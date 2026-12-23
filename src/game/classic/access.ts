// Secret "Classic" mode access gate.
//
// Classic is only for a select few. The server is authoritative:
// netlify/functions/classic-access.ts checks the signed-in username
// against this allowlist, and create-game rejects Classic requests
// from anyone else. The client uses the same list only to decide
// whether to even ask the server, so non-allowlisted players never
// see the mode named anywhere in the UI.
//
// To add someone: set the CLASSIC_ALLOWLIST environment variable in
// Netlify to a comma-separated list of exact Robits usernames. When
// set, it replaces the default list below. Usernames are matched
// case-insensitively with surrounding space ignored.
export const DEFAULT_CLASSIC_ALLOWLIST: readonly string[] = [
  "Enirrisky",
  "Mica Botworks",
  "Douglas Botworks",
];

export function parseClassicAllowlist(
  envValue: string | undefined | null
): string[] {
  if (envValue && envValue.trim()) {
    return envValue
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean);
  }
  return [...DEFAULT_CLASSIC_ALLOWLIST];
}

export function isClassicAllowed(
  username: string | undefined | null,
  envValue?: string | undefined | null
): boolean {
  if (!username || !username.trim()) return false;
  const wanted = username.trim().toLowerCase();
  return parseClassicAllowlist(envValue).some(
    (name) => name.trim().toLowerCase() === wanted
  );
}

/** True when a create/join/submit payload is asking for Classic. */
export function requestsClassicMode(
  query: Record<string, string | undefined> | null | undefined,
  body: unknown
): boolean {
  const isClassic = (value: unknown) =>
    typeof value === "string" && value.trim().toLowerCase() === "classic";
  if (query && (isClassic(query.mode) || isClassic(query.gameMode))) {
    return true;
  }
  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    if (isClassic(record.mode) || isClassic(record.gameMode)) return true;
    if (record.classic === true) return true;
  }
  return false;
}
