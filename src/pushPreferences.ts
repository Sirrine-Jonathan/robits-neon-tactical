/** Push notification types and per-type preferences (shared client/server). */
export const PUSH_TYPES = [
  "turn_ready",
  "invite",
  "game_start",
  "game_end",
  "friend_add",
  "deadline",
] as const;
export type PushType = (typeof PUSH_TYPES)[number];
export type PushPreferences = Record<PushType, boolean>;

export const PUSH_TYPE_LABELS: Record<PushType, { label: string; description: string }> = {
  turn_ready: { label: "Turn ready", description: "Everyone locked in and your next program is available." },
  invite: { label: "Game invites", description: "Someone invites you to a game or a play-again game." },
  game_start: { label: "Game starts", description: "A game you are in begins." },
  game_end: { label: "Game ends", description: "A game you are in finishes." },
  friend_add: { label: "Friend adds", description: "Someone adds you as a friend." },
  deadline: { label: "Deadline warning", description: "About 1 hour left to submit your move." },
};

export function defaultPushPreferences(): PushPreferences {
  return {
    turn_ready: true, invite: true, game_start: true,
    game_end: true, friend_add: true, deadline: true,
  };
}

/** Unknown/missing keys default on; only explicit false turns a type off. */
export function normalizePushPreferences(input: unknown): PushPreferences {
  const prefs = defaultPushPreferences();
  if (input && typeof input === "object") {
    for (const type of PUSH_TYPES) {
      if ((input as Record<string, unknown>)[type] === false) prefs[type] = false;
    }
  }
  return prefs;
}

export function shouldSendPush(
  masterEnabled: boolean,
  prefs: unknown,
  type: PushType
): boolean {
  return masterEnabled && normalizePushPreferences(prefs)[type];
}
